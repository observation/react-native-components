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
 * @param uri - The uri of the image
 * @param track - Called with the uri of each file that is written, to delete it afterwards
 */
const removeExifOrientation = (uri: string, track: (uri: string) => string) => {
  Log.debug('cropImage:removeExifOrientation')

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
const deleteFiles = (uris: string[]) => {
  Log.debug('cropImage:deleteFiles', uris.length)

  return Promise.all(
    uris.map((uri) =>
      FileSystem.unlink(toPath(uri)).catch((error) => Log.error('cropImage:deleteFiles failed', uri, error)),
    ),
  )
}

/**
 * Crops the image to the given region, as returned by the `CropZoom` component of react-native-zoom-toolkit.
 * The cropped image is moved to `outputDir`, and the files of the steps in between are
 * deleted, also when cropping fails. The original image is left as it is.
 *
 * @param uri - The uri of the image to crop
 * @param cropRegion - The region of the (rotated) image to crop to
 * @param outputDir - The directory where the cropped image is moved to. It is created if it doesn't exist.
 * @returns A promise that resolves to the uri and size of the cropped image
 */
const cropImage = (uri: string, cropRegion: CropRegion, outputDir: string): Promise<ImageFile> => {
  Log.debug('cropImage', cropRegion, outputDir)

  const { originX, originY, width, height, rotation } = cropRegion
  const rotationMode = getRotationMode(rotation)

  const intermediateFiles: string[] = []
  const track = (intermediateUri: string) => {
    Log.debug('cropImage:track', intermediateUri)
    intermediateFiles.push(intermediateUri)
    return intermediateUri
  }

  // Rotating also applies the EXIF orientation
  return (
    rotationMode ? RNPhotoManipulator.rotateImage(uri, rotationMode).then(track) : removeExifOrientation(uri, track)
  )
    .then((newUri) => RNPhotoManipulator.crop(newUri, { x: originX, y: originY, width, height }))
    .then((croppedUri) => moveToDirectory(croppedUri, outputDir))
    .then((movedUri) => ({ uri: movedUri, width, height }))
    .finally(() => deleteFiles(intermediateFiles))
}

export default cropImage
