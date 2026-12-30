import { Platform } from 'react-native'

import FileSystem from 'react-native-fs'
import RNPhotoManipulator, { FlipMode, RotationMode } from 'react-native-photo-manipulator'

import Log from './Log'
import type CropRegion from '../data/CropRegion'
import type ImageFile from '../data/ImageFile'

const getRotationMode = (rotation: number) => {
  Log.debug('cropImage:getRotationMode', rotation)

  switch (rotation) {
    case 90:
      return RotationMode.R90
    case 180:
      return RotationMode.R180
    case 270:
      return RotationMode.R270
  }
}

/** Returns the local path of a file uri, as react-native-fs expects */
const toPath = (uri: string) => {
  Log.debug('cropImage:toPath', uri)

  return decodeURI(uri.replace(/^file:\/\//, ''))
}

/**
 * Removes the EXIF orientation by applying it to the pixels, as the cropper doesn't support it.
 * Flipping twice gives the same image, without the orientation.
 *
 * On iOS the image is returned as it is: it must already be upright, and flipping it twice can crash the app.
 * Android can do the same once Observation normalizes all picked photos, see
 * https://github.com/observation/app/issues/1496.
 *
 * @param uri - The uri of the image
 * @param track - Called with the uri of each file that is written, to delete it afterwards
 */
const removeExifOrientation = (uri: string, track: (uri: string) => string) => {
  Log.debug('cropImage:removeExifOrientation')

  if (Platform.OS === 'ios') {
    return Promise.resolve(uri)
  }

  return RNPhotoManipulator.flipImage(uri, FlipMode.Vertical)
    .then(track)
    .then((flippedUri) => RNPhotoManipulator.flipImage(flippedUri, FlipMode.Vertical))
    .then(track)
}

/** Moves a file into the given directory, keeping its name, and returns the uri of the moved file */
const moveToDirectory = (uri: string, directory: string) => {
  Log.debug('cropImage:moveToDirectory', uri, directory)

  const path = toPath(uri)
  const destination = `${directory}/${path.split('/').pop()}`
  return FileSystem.mkdir(directory)
    .then(() => FileSystem.moveFile(path, destination))
    .then(() => `file://${destination}`)
}

/** Deletes the given files. A file that can't be deleted is logged as an error, without failing the crop. */
const deleteFiles = (uris: Set<string>) => {
  Log.debug('cropImage:deleteFiles', uris.size)

  return Promise.all(
    Array.from(uris).map((uri) =>
      FileSystem.unlink(toPath(uri)).catch((error) => Log.error('cropImage:deleteFiles failed', uri, error)),
    ),
  )
}

/**
 * Crops the image to the given region, as returned by the `CropZoom` component of react-native-zoom-toolkit.
 * The cropped image is moved to `outputDir`, and the files of the steps in between are
 * deleted, also when cropping fails. The original image is left as it is.
 *
 * @param uri - The uri of the image to crop. On iOS the image must be upright (without EXIF orientation), otherwise the
 * wrong area is cropped.
 * @param cropRegion - The region of the (rotated) image to crop to
 * @param outputDir - The directory where the cropped image is moved to. It is created if it doesn't exist.
 * @returns A promise that resolves to the uri and size of the cropped image
 */
const cropImage = (uri: string, cropRegion: CropRegion, outputDir: string): Promise<ImageFile> => {
  Log.debug('cropImage', cropRegion, outputDir)

  const { originX, originY, width, height, rotation } = cropRegion
  const rotationMode = getRotationMode(rotation)

  const intermediateFiles = new Set<string>()
  const track = (intermediateUri: string) => {
    Log.debug('cropImage:track', intermediateUri)
    intermediateFiles.add(intermediateUri)
    return intermediateUri
  }
  const untrack = (intermediateUri: string) => {
    Log.debug('cropImage:untrack', intermediateUri)
    intermediateFiles.delete(intermediateUri)
  }

  // Rotating also applies the EXIF orientation
  return (
    (rotationMode ? RNPhotoManipulator.rotateImage(uri, rotationMode).then(track) : removeExifOrientation(uri, track))
      .then((newUri) => RNPhotoManipulator.crop(newUri, { x: originX, y: originY, width, height }))
      .then(track)
      // The cropped image is tracked until it's moved, so it's also deleted when moving fails
      .then((croppedUri) =>
        moveToDirectory(croppedUri, outputDir).then((movedUri) => {
          untrack(croppedUri)
          return movedUri
        }),
      )
      .then((movedUri) => ({ uri: movedUri, width, height }))
      .finally(() => deleteFiles(intermediateFiles))
  )
}

const UUID = '[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}'

/**
 * Names of the temporary files react-native-photo-manipulator writes on iOS: a UUID with an extension. Also matches the
 * `-scaled` copies that apps wrote next to a crop. Any extension or none is matched, so a new image format isn't missed.
 * Update this pattern when react-native-photo-manipulator changes its naming, or is replaced.
 */
const iosPattern = new RegExp(`^${UUID}(-scaled)?(\\.\\w+)?$`, 'i')

/**
 * Names of the temporary files react-native-photo-manipulator writes on Android. Update this pattern when
 * react-native-photo-manipulator changes its naming, or is replaced.
 */
const androidPattern = /^RNPM_/

/**
 * Deletes the files directly in the given directory whose name matches the pattern. Subdirectories are left alone.
 *
 * A directory that isn't available is skipped. Failing to read the directory or to delete a file is unexpected, and
 * logged as an error.
 */
const cleanDirectory = (directory: string | null, pattern: RegExp): Promise<void> => {
  Log.debug('cropImage:cleanDirectory', directory)

  if (!directory) {
    return Promise.resolve()
  }

  return FileSystem.readDir(directory)
    .then((items) =>
      Promise.all(
        items
          .filter((item) => item.isFile() && pattern.test(item.name))
          .map((item) =>
            FileSystem.unlink(item.path).catch((error) =>
              Log.error('cropImage:cleanDirectory delete failed', item.path, error),
            ),
          ),
      ),
    )
    .then((files) => Log.debug('cropImage:cleanDirectory done', directory, files.length))
    .catch((error) => Log.error('cropImage:cleanDirectory read failed', directory, error))
}

/**
 * Deletes the temporary files react-native-photo-manipulator left behind in the cache directories, for example when
 * `cropImage` was interrupted. Call it when no image is being cropped, e.g. at startup.
 *
 * The cache directories are shared with other libraries, so only files recognized by their name are deleted, and
 * subdirectories are left alone.
 *
 * @returns A promise that resolves when done. Errors are logged, not passed on.
 */
export const cleanCropCache = (): Promise<void> => {
  Log.debug('cropImage:cleanCropCache')

  if (Platform.OS === 'ios') {
    return cleanDirectory(FileSystem.CachesDirectoryPath, iosPattern)
  }

  // react-native-photo-manipulator writes to the external or the internal cache directory, whichever has more free
  // space. FileSystem.ExternalCachesDirectoryPath is `null` on a device without external storage, although
  // react-native-fs types it as a string.
  return Promise.all([
    cleanDirectory(FileSystem.ExternalCachesDirectoryPath, androidPattern),
    cleanDirectory(FileSystem.CachesDirectoryPath, androidPattern),
  ]).then(() => undefined)
}

export default cropImage
