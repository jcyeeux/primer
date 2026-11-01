export interface PyError {
  type: string;
  message: string;
  line: number | null;
}

/** Turns a Python error into one plain-language sentence, pointing at the line. */
export function explainError(err: PyError): string {
  const at = err.line ? `Line ${err.line}` : 'Your code';
  const m = err.message;
  const name = /name '([^']+)' is not defined/.exec(m)?.[1];

  switch (err.type) {
    case 'Stopped':
      return 'You stopped the run.';
    case 'Timeout':
      return 'Your code ran for more than 5 seconds, so it was stopped. A loop that never ends is the usual cause.';
    case 'SyntaxError':
      if (/was never closed/.test(m)) return `${at} opens a bracket that's never closed. Add the matching ) ] or }.`;
      if (/unmatched/.test(m)) return `${at} has a closing bracket without an opening one.`;
      if (/unterminated string|EOL while scanning|unterminated triple/.test(m))
        return `${at} starts some text with a quote but never closes it. Add the matching quote mark.`;
      if (/expected ':'/.test(m)) return `${at} needs a colon (:) at the end.`;
      if (/Did you mean/.test(m)) return `${at} has a typo Python can't read. ${m.slice(m.indexOf('Did you mean'))}`;
      return `${at} has something Python can't read. Check for a missing colon, quote or bracket.`;
    case 'IndentationError':
    case 'TabError':
      if (/expected an indented block/.test(m)) return `${at} should be indented (pushed right) under the line above it.`;
      if (/unexpected indent/.test(m)) return `${at} is indented, but nothing above it asks for indentation.`;
      return `${at} isn't lined up with the code around it. Check the spaces at the start of the line.`;
    case 'NameError':
      return name
        ? `${at} uses \`${name}\`, but nothing called \`${name}\` exists yet. Check the spelling, or create it first.`
        : `${at} uses a name Python doesn't know yet.`;
    case 'TypeError':
      if (/can only concatenate str/.test(m) || /unsupported operand type.*str/.test(m))
        return `${at} joins text and a number with +. Turn the number into text first with str(...).`;
      if (/not callable/.test(m)) return `${at} puts () after something that isn't a function.`;
      if (/missing \d+ required positional argument/.test(m)) return `${at} calls a function without all the values it needs.`;
      if (/takes \d+ positional argument/.test(m)) return `${at} gives a function more values than it accepts.`;
      return `${at} uses a value of the wrong type for this operation.`;
    case 'ZeroDivisionError':
      return `${at} divides by zero, which has no answer.`;
    case 'IndexError':
      return `${at} asks for a position that's past the end of the list. Positions start at 0.`;
    case 'KeyError':
      return `${at} looks up a key (${m}) that isn't in the dictionary.`;
    case 'AttributeError': {
      const attr = /has no attribute '([^']+)'/.exec(m)?.[1];
      return attr ? `${at} uses \`.${attr}\`, which this kind of value doesn't have.` : `${at} uses a method this value doesn't have.`;
    }
    case 'ValueError':
      if (/invalid literal for int/.test(m)) return `${at} tries to turn text into a whole number, but the text isn't a number.`;
      return `${at} gives a function a value it can't use.`;
    case 'ModuleNotFoundError':
    case 'ImportError':
      return `${at} imports a package that isn't available in the browser.`;
    case 'RuntimeError':
      if (/input\(\)/.test(m)) return m;
      return `${at} stopped with a runtime error.`;
    case 'RecursionError':
      return `${at} calls a function inside itself without ever stopping.`;
    default:
      return `${at} stopped with a ${err.type}.`;
  }
}
