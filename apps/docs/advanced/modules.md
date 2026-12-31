# Modules

Import standard library modules or local `.su` modules with `import ... from "..."`.

## Standard library imports

```su
import math from "stdlib/math"
print(math.sqrt(25))
```

Built-in modules: `stdlib/console`, `stdlib/math`, `stdlib/string`, `stdlib/array`, `stdlib/object`, `stdlib/json`, `stdlib/file` (opt-in via `--allow-fs` / `--fs-root`), and `stdlib/time`.

## Local `.su` modules

Create `modules/math.su`:

```su
fun square(x) {
    return x * x
}
```

Import it relative to your entry script:

```su
import localMath from "./modules/math"
print(localMath.square(4)) // 16
```

Relative `.su` imports are cached, checked for circular dependencies, and restricted to the entry script's directory to prevent path traversal.
