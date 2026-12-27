import Log, { setLogger } from '../Log'

const levels = ['trace', 'debug', 'info', 'warn', 'error'] as const

const createLogger = () => ({
  trace: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
})

describe('Log', () => {
  describe('Without a logger of the app', () => {
    test.each(['warn', 'error'] as const)('%s is shown in the console', (level) => {
      // GIVEN
      const consoleSpy = jest.spyOn(console, level).mockImplementation(() => {})

      // WHEN
      Log[level]('Test:log', 123)

      // THEN
      expect(consoleSpy).toHaveBeenCalledWith('Test:log', 123)
      consoleSpy.mockRestore()
    })

    test.each(['trace', 'debug', 'info'] as const)('%s is ignored', (level) => {
      // GIVEN
      const consoleSpies = (['trace', 'debug', 'info', 'log'] as const).map((method) =>
        jest.spyOn(console, method).mockImplementation(() => {}),
      )

      // WHEN
      Log[level]('Test:log')

      // THEN
      consoleSpies.forEach((consoleSpy) => {
        expect(consoleSpy).not.toHaveBeenCalled()
        consoleSpy.mockRestore()
      })
    })
  })

  describe('With the logger of the app', () => {
    test.each(levels)('%s is passed on with all arguments', (level) => {
      // GIVEN
      const appLogger = createLogger()
      setLogger(appLogger)
      const error = new Error('Some error')

      // WHEN
      Log[level]('Test:log', error)

      // THEN
      levels.forEach((other) => expect(appLogger[other]).toHaveBeenCalledTimes(other === level ? 1 : 0))
      expect(appLogger[level]).toHaveBeenCalledWith('Test:log', error)
    })
  })
})
