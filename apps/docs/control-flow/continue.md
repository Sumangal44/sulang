# Continue

`continue` skips to the next iteration of the nearest enclosing loop.

```su
let s = 0
for i in 1..5 {
    if i == 3 {
        continue
    }
    s += i
}
// s is 1 + 2 + 4 + 5 = 12
```
