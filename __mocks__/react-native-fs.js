export default {
  CachesDirectoryPath: '/caches',
  ExternalCachesDirectoryPath: '/external-caches',
  mkdir: jest.fn().mockImplementation(() => Promise.resolve()),
  moveFile: jest.fn().mockImplementation(() => Promise.resolve()),
  readDir: jest.fn().mockImplementation(() => Promise.resolve([])),
  unlink: jest.fn().mockImplementation(() => Promise.resolve()),
}
