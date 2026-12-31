export interface PlaygroundExample {
  id: string;
  title: string;
  description: string;
  code: string;
}

export const PLAYGROUND_EXAMPLES: PlaygroundExample[] = [
  {
    id: "hello",
    title: "Hello World",
    description: "Basic output with print and println.",
    code: `print("Hello, World!")
println("Welcome to SuLang!")
`
  },
  {
    id: "variables",
    title: "Variables & Types",
    description: "Mutable variables, constants, logical operators, and string concatenation.",
    code: `let name = "Sumangal"
let age = 20
const PI = 3.14159

println("Name: " + name)
println("Age: " + age)
println("PI: " + PI)

let isAdult = age >= 18 and not false
println("Adult:", isAdult)
`
  },
  {
    id: "loops",
    title: "Loops & Control Flow",
    description: "For ranges, while loops, break, and continue.",
    code: `let sum = 0
for i in 1..10 {
    if i == 5 {
        continue
    }
    sum += i
}
println("Sum (1..10 skipping 5):", sum)

let n = 0
while n < 5 {
    n += 1
    if n == 3 {
        break
    }
}
println("Stopped at:", n)
`
  },
  {
    id: "functions",
    title: "Functions & Closures",
    description: "Recursion, higher-order functions, and lexical closures.",
    code: `fun fact(n) {
    if n <= 1 {
        return 1
    }
    return n * fact(n - 1)
}

fun makeAdder(x) {
    return fun(y) {
        return x + y
    }
}

println("5! =", fact(5))
let add10 = makeAdder(10)
println("add10(7) =", add10(7))
`
  },
  {
    id: "collections",
    title: "Arrays & Objects",
    description: "Array methods with lambdas, indexing, and object properties.",
    code: `let numbers = [1, 2, 3, 4, 5]
numbers.push(6)

let evens = numbers.filter(fun(n) { return n % 2 == 0 })
let doubled = evens.map(fun(n) { return n * 2 })
let total = doubled.reduce(fun(acc, n) { return acc + n }, 0)

println("Evens:", evens)
println("Doubled:", doubled)
println("Total:", total)

let user = {
    name: "Sumangal",
    role: "Creator"
}
println(user.name + " - " + user.role)
`
  },
  {
    id: "classes",
    title: "Classes & Instances",
    description: "Constructors with init, instance fields, and methods.",
    code: `class Counter {
    fun init(start) {
        this.value = start
    }

    fun increment(step) {
        this.value += step
        return this.value
    }

    fun report() {
        println("Counter value:", this.value)
    }
}

let c = Counter(10)
c.increment(5)
c.increment(3)
c.report()
`
  },
  {
    id: "errors",
    title: "Error Handling",
    description: "Catch runtime errors and custom thrown errors with try/catch.",
    code: `try {
    let result = 10 / 0
    println(result)
} catch error {
    println("Caught:", error.message)
}

fun divide(a, b) {
    if b == 0 {
        throw "Cannot divide by zero"
    }
    return a / b
}

try {
    println(divide(20, 4))
    println(divide(20, 0))
} catch err {
    println("Custom error:", err.message)
}
`
  },
  {
    id: "stdlib",
    title: "Standard Library",
    description: "Safe stdlib modules available in the browser playground.",
    code: `import math from "stdlib/math"
import string from "stdlib/string"
import json from "stdlib/json"
import array from "stdlib/array"

println("sqrt(25) =", math.sqrt(25))
println("2^8 =", math.pow(2, 8))
println(string.upper("  hello sulang  ").trim())

let data = json.parse("{\\"lang\\": \\"SuLang\\", \\"items\\": [1, 2, 3]}")
let scaled = array.map(data.items, fun(x) { return x * 10 })
println("Scaled JSON:", json.stringify(scaled))
`
  }
];
