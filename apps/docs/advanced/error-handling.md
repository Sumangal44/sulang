# Error Handling

Use `try` / `catch` to handle runtime errors and custom errors thrown with `throw`.

```su
try {
    let result = 10 / 0
    print(result)
} catch error {
    print(error.message)
}
```

## Throwing custom errors

Use `throw` with a string, object, or any value:

```su
fun parsePositive(n) {
    if n < 0 {
        throw "Number must be non-negative"
    }
    return n
}

try {
    parsePositive(-1)
} catch err {
    print(err.message)
}
```

## Error object properties

For runtime errors (such as division by zero, modulo by zero, undefined properties, or out-of-bounds array indexing), the caught error object provides:

- `name` — `"RuntimeError"` (or `"Error"` for thrown values)
- `message` — human-readable error message
- `line` — source line number
- `column` — source column number

If you `throw` an object containing a `message` field, those properties are preserved on the caught object. Control-flow signals (`return`, `break`, `continue`) are never swallowed by `try` / `catch`.

You can also omit the catch variable if you do not need it:

```su
try {
    throw "ignored"
} catch {
    print("Recovered")
}
```
