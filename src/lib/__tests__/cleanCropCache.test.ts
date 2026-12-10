import { Platform } from 'react-native'

import FileSystem, { type ReadDirItem } from 'react-native-fs'

import { cleanCropCache } from '../cropImage'
import Log from '../Log'

const file = (directory: string, name: string) =>
  ({ name, path: `${directory}/${name}`, isFile: () => true, isDirectory: () => false }) as ReadDirItem

const directory = (parent: string, name: string) =>
  ({ name, path: `${parent}/${name}`, isFile: () => false, isDirectory: () => true }) as ReadDirItem

const mockDirectories = (contents: Record<string, ReadDirItem[]>) =>
  jest.mocked(FileSystem.readDir).mockImplementation((path) => Promise.resolve(contents[path] ?? []))

/**
 * Sets the external cache directory, or `null` for a device without external storage.
 * The cast is needed because react-native-fs types the directory as always present.
 */
const setExternalCachesDirectoryPath = (path: string | null) => {
  ;(FileSystem as { ExternalCachesDirectoryPath: string | null }).ExternalCachesDirectoryPath = path
}

const deletedPaths = () => jest.mocked(FileSystem.unlink).mock.calls.map(([path]) => path)

describe('cleanCropCache', () => {
  const originalOS = Platform.OS
  const originalExternalCachesDirectoryPath = FileSystem.ExternalCachesDirectoryPath

  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    Platform.OS = originalOS
    setExternalCachesDirectoryPath(originalExternalCachesDirectoryPath)
  })

  describe('iOS', () => {
    const caches = FileSystem.CachesDirectoryPath

    beforeEach(() => {
      Platform.OS = 'ios'
    })

    test('Temporary image files are deleted, whatever their extension', async () => {
      // GIVEN
      mockDirectories({
        [caches]: [
          file(caches, '10D84586-BA71-4049-81AC-66820623A04C.jpg'),
          file(caches, '2E755D8A-1161-4AEC-92A1-6890B4C6CA7D-scaled.jpg'),
          file(caches, '5D4448CC-68EC-4AFB-A58C-8919C88DD7CE.png'),
          file(caches, '91d30e06-c70a-4d27-91fa-6ebf531607bf.heic'),
        ],
      })

      // WHEN
      await cleanCropCache()

      // THEN
      expect(deletedPaths().sort()).toEqual([
        `${caches}/10D84586-BA71-4049-81AC-66820623A04C.jpg`,
        `${caches}/2E755D8A-1161-4AEC-92A1-6890B4C6CA7D-scaled.jpg`,
        `${caches}/5D4448CC-68EC-4AFB-A58C-8919C88DD7CE.png`,
        `${caches}/91d30e06-c70a-4d27-91fa-6ebf531607bf.heic`,
      ])
    })

    test('Other files and directories are left alone', async () => {
      // GIVEN
      mockDirectories({
        [caches]: [
          file(caches, 'empty.vtt'),
          file(caches, 'aB3dE5gH7jK9mN1.jpg'),
          file(caches, 'RNPM_123.jpg'),
          file(caches, 'prefix-10D84586-BA71-4049-81AC-66820623A04C.jpg'),
          directory(caches, 'com.crashlytics.data'),
          directory(caches, 'com.hackemist.SDImageCache'),
          directory(caches, '10D84586-BA71-4049-81AC-66820623A04C'),
        ],
      })

      // WHEN
      await cleanCropCache()

      // THEN
      expect(FileSystem.readDir).toHaveBeenCalledTimes(1)
      expect(FileSystem.readDir).toHaveBeenCalledWith(caches)
      expect(FileSystem.unlink).not.toHaveBeenCalled()
    })
  })

  describe('Android', () => {
    const caches = FileSystem.CachesDirectoryPath
    const externalCaches = FileSystem.ExternalCachesDirectoryPath

    beforeEach(() => {
      Platform.OS = 'android'
    })

    test('Temporary image files are deleted from the external and the internal cache directory', async () => {
      // GIVEN
      mockDirectories({
        [externalCaches]: [
          file(externalCaches, 'RNPM_1234567890.jpg'),
          file(externalCaches, 'RNPM_1234567890-scaled.jpg'),
        ],
        [caches]: [file(caches, 'RNPM_0987654321.png')],
      })

      // WHEN
      await cleanCropCache()

      // THEN
      expect(deletedPaths().sort()).toEqual([
        `${caches}/RNPM_0987654321.png`,
        `${externalCaches}/RNPM_1234567890-scaled.jpg`,
        `${externalCaches}/RNPM_1234567890.jpg`,
      ])
    })

    test('Other files and directories are left alone', async () => {
      // GIVEN
      mockDirectories({
        [externalCaches]: [
          file(externalCaches, '10D84586-BA71-4049-81AC-66820623A04C.jpg'),
          directory(externalCaches, 'temp'),
          directory(externalCaches, 'RNPM_directory'),
        ],
        [caches]: [file(caches, 'image.jpg'), directory(caches, 'Crash Reports'), directory(caches, 'image_cache')],
      })

      // WHEN
      await cleanCropCache()

      // THEN
      expect(FileSystem.unlink).not.toHaveBeenCalled()
    })
  })

  describe('Errors', () => {
    beforeEach(() => {
      Platform.OS = 'android'
      jest.spyOn(Log, 'error').mockImplementation(() => {})
    })

    test('Without external storage, only the internal cache directory is cleaned', async () => {
      // GIVEN
      setExternalCachesDirectoryPath(null)
      mockDirectories({ [FileSystem.CachesDirectoryPath]: [file(FileSystem.CachesDirectoryPath, 'RNPM_1.jpg')] })

      // WHEN
      await cleanCropCache()

      // THEN
      expect(FileSystem.readDir).toHaveBeenCalledTimes(1)
      expect(deletedPaths()).toEqual([`${FileSystem.CachesDirectoryPath}/RNPM_1.jpg`])
      expect(Log.error).not.toHaveBeenCalled()
    })

    test('When a directory cannot be read, the error is logged and the other directory is still cleaned', async () => {
      // GIVEN
      const error = new Error('Permission denied')
      jest
        .mocked(FileSystem.readDir)
        .mockImplementation((path) =>
          path === FileSystem.ExternalCachesDirectoryPath
            ? Promise.reject(error)
            : Promise.resolve([file(path, 'RNPM_1.jpg')]),
        )

      // WHEN
      await cleanCropCache()

      // THEN
      expect(deletedPaths()).toEqual([`${FileSystem.CachesDirectoryPath}/RNPM_1.jpg`])
      expect(Log.error).toHaveBeenCalledWith(
        'cropImage:cleanDirectory read failed',
        FileSystem.ExternalCachesDirectoryPath,
        error,
      )
    })

    test('When a file can not be deleted, the error is logged and the other files are still deleted', async () => {
      // GIVEN
      const error = new Error('File in use')
      const externalCaches = FileSystem.ExternalCachesDirectoryPath
      mockDirectories({ [externalCaches]: [file(externalCaches, 'RNPM_1.jpg'), file(externalCaches, 'RNPM_2.jpg')] })
      jest.mocked(FileSystem.unlink).mockRejectedValueOnce(error)

      // WHEN
      const result = cleanCropCache()

      // THEN
      await expect(result).resolves.toBeUndefined()
      expect(deletedPaths().sort()).toEqual([`${externalCaches}/RNPM_1.jpg`, `${externalCaches}/RNPM_2.jpg`])
      expect(Log.error).toHaveBeenCalledWith(
        'cropImage:cleanDirectory delete failed',
        `${externalCaches}/RNPM_1.jpg`,
        error,
      )
    })
  })
})
