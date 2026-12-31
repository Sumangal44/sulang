# Introduction

SuLang is a modern, simple and extensible programming language with a clean,
readable syntax and a tree-walking interpreter implemented in TypeScript.

It runs on Node.js and is distributed as the `su` command-line tool.

## Design philosophy

- Simple syntax
- Modern language features
- Readable code
- Strong developer experience
- Extensible architecture
- Good error messages
- Reliable runtime
- Modular standard library

## What SuLang looks like

```su
print("Hello, World!")

let name = input("What is your name? ")
println("Hello " + name)

let age = 20
if age >= 18 {
    print("Adult")
} else {
    print("Minor")
}

fun greet(name) {
    return "Hello " + name
}

print(greet("Sumangal"))
```

## Next steps

- [Installation](./installation)
- [Quick Start](./quickstart)
