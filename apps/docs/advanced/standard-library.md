# Standard Library

The standard library is modular and browser-safe. Import any module with `import <name> from "stdlib/<name>"`.

## Console (`stdlib/console`)

`print`, `println`, and `input` are also available globally without importing. Note that both `print` and `println` append a newline after space-separated arguments.

## Math (`stdlib/math`)

- `sqrt(x)` — square root (throws on negative input)
- `pow(x, y)` — exponentiation
- `abs(x)` — absolute value
- `floor(x)` — round down
- `ceil(x)` — round up
- `round(x)` — round to nearest integer
- `random()` — pseudo-random number in `[0, 1)`

## String (`stdlib/string`)

- `upper(s)`, `lower(s)`, `trim(s)`
- `split(s, sep)`
- `replace(s, search, replacement)`
- `includes(s, substring)`

Strings also expose `.length`, indexing (`s[0]`), and instance methods (`.upper()`, `.lower()`, `.trim()`, `.split()`, `.replace()`, `.includes()`).

## Array (`stdlib/array`)

- `push(arr, value)`, `pop(arr)`
- `map(arr, fn)`, `filter(arr, fn)`, `reduce(arr, fn, initial)` (supports user-defined SuLang functions and lambdas)
- `length(arr)`

Arrays also expose `.length`, indexing (`arr[0]`, `arr[0] = value`), and instance methods (`.push()`, `.pop()`, `.map()`, `.filter()`, `.reduce()`, `.includes()`, `.join()`).

## Object (`stdlib/object`)

- `length(obj)`
- `keys(obj)`
- `values(obj)`
- `entries(obj)`
- `has(obj, key)`

## JSON (`stdlib/json`)

- `parse(text)` — parses JSON into SuLang values
- `stringify(value)` — serializes SuLang values (detects circular references and rejects non-data values like functions/classes)

## File (`stdlib/file`)

- `read(path)`, `write(path, content)`, `exists(path)`

Filesystem access is **disabled by default**. In the CLI, pass `--allow-fs` (scoped to the script directory) or `--fs-root <dir>` (scoped to `<dir>`). Paths containing null bytes or escaping the root directory are rejected. `stdlib/file` is permanently disabled in the browser playground.

## Time (`stdlib/time`)

- `now()` — current timestamp in milliseconds
- `sleep(ms)` — synchronous wait for a non-negative finite number of milliseconds (disabled in the browser playground)
