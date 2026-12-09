import { Platform } from 'react-native'

import FileSystem from 'react-native-fs'

import Log from './Log'

const UUID = '[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}'

/**
 * Names of temporary image files on iOS: a UUID, optionally followed by `-scaled`, with any extension or none, so a new
 * image format isn't missed.
 */
const iosPattern = new RegExp(`^${UUID}(-scaled)?(\\.\\w+)?$`, 'i')

/** Names of temporary image files on Android */
const androidPattern = /^RNPM_/

/**
 * Deletes the files directly in the given directory whose name matches the pattern. Subdirectories are left alone.
 *
 * A directory that isn't available is skipped. Failing to read the directory or to delete a file is unexpected, and
 * logged as an error.
 */
const cleanDirectory = (directory: string | undefined, pattern: RegExp): Promise<void> => {
  Log.debug('cleanCache:cleanDirectory', directory)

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
              Log.error('cleanCache:cleanDirectory delete failed', item.path, error),
            ),
          ),
      ),
    )
    .then((files) => Log.debug('cleanCache:cleanDirectory done', directory, files.length))
    .catch((error) => Log.error('cleanCache:cleanDirectory read failed', directory, error))
}

/**
 * Deletes temporary image files left behind in the cache directories, for example when cropping was interrupted.
 * Call it when no image is being processed, e.g. at startup.
 *
 * The cache directories are shared, so only files recognized by their name are deleted, and subdirectories are left
 * alone.
 *
 * @returns A promise that resolves when done. Errors are logged, not passed on.
 */
const cleanCache = (): Promise<void> => {
  Log.debug('cleanCache')

  if (Platform.OS === 'ios') {
    return cleanDirectory(FileSystem.CachesDirectoryPath, iosPattern)
  }

  // Android has both an external and an internal cache directory
  return Promise.all([
    cleanDirectory(FileSystem.ExternalCachesDirectoryPath, androidPattern),
    cleanDirectory(FileSystem.CachesDirectoryPath, androidPattern),
  ]).then(() => undefined)
}

export default cleanCache
