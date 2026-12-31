# Error Handling

Use `try`/`catch` to handle runtime errors.

```su
try {
    let result = 10 / 0
} catch error {
    print(error.message)
}
```

The `catch` parameter receives the error object, which has a `message`
property.
