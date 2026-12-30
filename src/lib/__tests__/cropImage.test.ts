import { Platform } from 'react-native'

import FileSystem from 'react-native-fs'
import RNPhotoManipulator, { FlipMode, RotationMode } from 'react-native-photo-manipulator'

import cropImage from '../cropImage'
import Log from '../Log'

const uri = 'file:///path/to/photo.jpg'
const region = { originX: 10, originY: 20, width: 300, height: 400 }
const outputDir = '/output'

describe('cropImage', () => {
  const originalOS = Platform.OS

  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    Platform.OS = originalOS
  })

  test('Without rotation on iOS, the photo is cropped without flipping it', async () => {
    // GIVEN
    Platform.OS = 'ios'

    // WHEN
    const croppedImage = await cropImage(uri, { ...region, rotation: 0 }, outputDir)

    // THEN
    expect(RNPhotoManipulator.flipImage).not.toHaveBeenCalled()
    expect(RNPhotoManipulator.rotateImage).not.toHaveBeenCalled()
    expect(RNPhotoManipulator.crop).toHaveBeenCalledWith(uri, { x: 10, y: 20, width: 300, height: 400 })
    expect(croppedImage).toEqual({ uri: 'file:///output/cropped-photo.jpg', width: 300, height: 400 })
  })

  test('Without rotation on Android, the EXIF orientation is removed before cropping', async () => {
    // GIVEN
    Platform.OS = 'android'
    jest
      .mocked(RNPhotoManipulator.flipImage)
      .mockResolvedValueOnce('file:///cache/flipped-once.jpg')
      .mockResolvedValueOnce('file:///cache/flipped-twice.jpg')

    // WHEN
    const croppedImage = await cropImage(uri, { ...region, rotation: 0 }, outputDir)

    // THEN
    expect(RNPhotoManipulator.flipImage).toHaveBeenNthCalledWith(1, uri, FlipMode.Vertical)
    expect(RNPhotoManipulator.flipImage).toHaveBeenNthCalledWith(2, 'file:///cache/flipped-once.jpg', FlipMode.Vertical)
    expect(RNPhotoManipulator.rotateImage).not.toHaveBeenCalled()
    expect(RNPhotoManipulator.crop).toHaveBeenCalledWith('file:///cache/flipped-twice.jpg', {
      x: 10,
      y: 20,
      width: 300,
      height: 400,
    })
    expect(croppedImage).toEqual({ uri: 'file:///output/cropped-photo.jpg', width: 300, height: 400 })
  })

  test.each([
    [90, RotationMode.R90],
    [180, RotationMode.R180],
    [270, RotationMode.R270],
  ])('With a rotation of %i degrees, the photo is rotated before cropping', async (rotation, rotationMode) => {
    // WHEN
    const croppedImage = await cropImage(uri, { ...region, rotation }, outputDir)

    // THEN
    expect(RNPhotoManipulator.rotateImage).toHaveBeenCalledWith(uri, rotationMode)
    expect(RNPhotoManipulator.flipImage).not.toHaveBeenCalled()
    expect(RNPhotoManipulator.crop).toHaveBeenCalledWith('file:///path/to/rotated-photo.jpg', {
      x: 10,
      y: 20,
      width: 300,
      height: 400,
    })
    expect(croppedImage).toEqual({ uri: 'file:///output/cropped-photo.jpg', width: 300, height: 400 })
  })

  describe('Files', () => {
    test('The cropped photo is moved to the given directory, which is created if needed', async () => {
      // WHEN
      const croppedImage = await cropImage(uri, { ...region, rotation: 0 }, '/documents/scratch')

      // THEN
      expect(FileSystem.mkdir).toHaveBeenCalledWith('/documents/scratch')
      expect(FileSystem.moveFile).toHaveBeenCalledWith(
        '/path/to/cropped-photo.jpg',
        '/documents/scratch/cropped-photo.jpg',
      )
      expect(croppedImage.uri).toBe('file:///documents/scratch/cropped-photo.jpg')
    })

    test('Without rotation on iOS, the original photo is not deleted', async () => {
      // GIVEN
      Platform.OS = 'ios'

      // WHEN
      await cropImage(uri, { ...region, rotation: 0 }, outputDir)

      // THEN
      expect(FileSystem.unlink).not.toHaveBeenCalled()
    })

    test('Without rotation on Android, both flipped photos are deleted, but not the original photo', async () => {
      // GIVEN
      Platform.OS = 'android'
      jest
        .mocked(RNPhotoManipulator.flipImage)
        .mockResolvedValueOnce('file:///cache/flipped-once.jpg')
        .mockResolvedValueOnce('file:///cache/flipped-twice.jpg')

      // WHEN
      await cropImage(uri, { ...region, rotation: 0 }, outputDir)

      // THEN
      expect(FileSystem.unlink).toHaveBeenCalledTimes(2)
      expect(FileSystem.unlink).toHaveBeenCalledWith('/cache/flipped-once.jpg')
      expect(FileSystem.unlink).toHaveBeenCalledWith('/cache/flipped-twice.jpg')
    })

    test('With rotation, the rotated photo is deleted, but not the original photo', async () => {
      // WHEN
      await cropImage(uri, { ...region, rotation: 90 }, outputDir)

      // THEN
      expect(FileSystem.unlink).toHaveBeenCalledTimes(1)
      expect(FileSystem.unlink).toHaveBeenCalledWith('/path/to/rotated-photo.jpg')
    })

    test('When cropping fails, the rotated photo is still deleted', async () => {
      // GIVEN
      jest.mocked(RNPhotoManipulator.crop).mockRejectedValueOnce(new Error('Crop failed'))

      // WHEN
      const result = cropImage(uri, { ...region, rotation: 90 }, outputDir)

      // THEN
      await expect(result).rejects.toThrow('Crop failed')
      expect(FileSystem.unlink).toHaveBeenCalledWith('/path/to/rotated-photo.jpg')
      expect(FileSystem.moveFile).not.toHaveBeenCalled()
    })

    test('When moving fails, the cropped photo is deleted as well', async () => {
      // GIVEN
      jest.mocked(FileSystem.moveFile).mockRejectedValueOnce(new Error('Move failed'))

      // WHEN
      const result = cropImage(uri, { ...region, rotation: 90 }, outputDir)

      // THEN
      await expect(result).rejects.toThrow('Move failed')
      expect(FileSystem.unlink).toHaveBeenCalledTimes(2)
      expect(FileSystem.unlink).toHaveBeenCalledWith('/path/to/rotated-photo.jpg')
      expect(FileSystem.unlink).toHaveBeenCalledWith('/path/to/cropped-photo.jpg')
    })

    test('When the second flip fails on Android, the first flipped photo is still deleted', async () => {
      // GIVEN
      Platform.OS = 'android'
      jest
        .mocked(RNPhotoManipulator.flipImage)
        .mockResolvedValueOnce('file:///cache/flipped-once.jpg')
        .mockRejectedValueOnce(new Error('Flip failed'))

      // WHEN
      const result = cropImage(uri, { ...region, rotation: 0 }, outputDir)

      // THEN
      await expect(result).rejects.toThrow('Flip failed')
      expect(FileSystem.unlink).toHaveBeenCalledTimes(1)
      expect(FileSystem.unlink).toHaveBeenCalledWith('/cache/flipped-once.jpg')
    })

    test('When deleting a file fails, the error is logged and the cropped photo is still returned', async () => {
      // GIVEN
      const error = new Error('File not found')
      jest.mocked(FileSystem.unlink).mockRejectedValueOnce(error)
      jest.spyOn(Log, 'error').mockImplementation(() => {})

      // WHEN
      const croppedImage = await cropImage(uri, { ...region, rotation: 90 }, outputDir)

      // THEN
      expect(croppedImage.uri).toBe('file:///output/cropped-photo.jpg')
      expect(Log.error).toHaveBeenCalledWith('cropImage:deleteFiles failed', 'file:///path/to/rotated-photo.jpg', error)
    })

    test('A uri with encoded characters is moved by its decoded path', async () => {
      // GIVEN
      jest.mocked(RNPhotoManipulator.crop).mockResolvedValueOnce('file:///path/with%20space/cropped-photo.jpg')

      // WHEN
      await cropImage(uri, { ...region, rotation: 90 }, outputDir)

      // THEN
      expect(FileSystem.moveFile).toHaveBeenCalledWith(
        '/path/with space/cropped-photo.jpg',
        '/output/cropped-photo.jpg',
      )
    })
  })
})
