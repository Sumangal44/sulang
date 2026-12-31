---
title: "Introducing SuLang"
description: "A first look at SuLang, a modern, simple and extensible programming language."
pubDate: 2026-12-31
tags: ["announcement", "language"]
---

# Introducing SuLang

Today we're sharing SuLang, a modern, simple and extensible programming language built with TypeScript and JavaScript.

## What is SuLang?

SuLang is a dynamically typed language powered by a real lexer, Pratt expression parser, static semantic analyzer, and tree-walking interpreter. It never uses `eval()` or `Function()`.

```su
print("Hello, World!")

let name = input("What is your name? ")
println("Hello " + name)
```

## Error handling and modules

```su
import math from "stdlib/math"

try {
    println(math.sqrt(25))
    println(10 / 0)
} catch error {
    println("Caught:", error.message)
}
```

## Try it out

Run SuLang locally with the `su` CLI or experiment directly in the [browser playground](/playground).
