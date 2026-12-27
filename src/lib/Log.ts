/* eslint-disable no-console, observation/no-function-without-logging */
type LogFunction = (...args: unknown[]) => void

type Logger = {
  trace: LogFunction
  debug: LogFunction
  info: LogFunction
  warn: LogFunction
  error: LogFunction
}

const ignore: LogFunction = () => {}

/** Used until the app supplies its own logger: only shows problems */
const defaultLogger: Logger = {
  trace: ignore,
  debug: ignore,
  info: ignore,
  warn: (...args) => console.warn(...args),
  error: (...args) => console.error(...args),
}

let logger = defaultLogger

/** Set the logger of the app, which then receives all logging of this library */
const setLogger = (appLogger: Logger) => {
  logger = appLogger
}

/** Passes on all logging to the current logger, so it can be imported before the app has set its logger */
const Log: Logger = {
  trace: (...args) => logger.trace(...args),
  debug: (...args) => logger.debug(...args),
  info: (...args) => logger.info(...args),
  warn: (...args) => logger.warn(...args),
  error: (...args) => logger.error(...args),
}

export default Log

export { setLogger }
export type { Logger }
