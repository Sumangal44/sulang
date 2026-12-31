# Closures

Functions capture the environment in which they are declared.

```su
fun makeAdder(x) {
    return fun(y) {
        return x + y
    }
}

let add5 = makeAdder(5)
print(add5(10)) // 15
```
