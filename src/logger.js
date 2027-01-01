'use strict';

function format(level, args) {
  const parts = args.map((a) => {
    if (a instanceof Error) return a.stack || a.message;
    if (typeof a === 'object') return JSON.stringify(a);
    return String(a);
  });
  return `${new Date().toISOString()} ${level.padEnd(5)} ${parts.join(' ')}`;
}

const logger = {
  info: (...args) => console.log(format('INFO', args)),
  warn: (...args) => console.warn(format('WARN', args)),
  error: (...args) => console.error(format('ERROR', args)),
};

module.exports = { logger };
