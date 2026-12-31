# Classes

Classes are declared with `class` and constructed by calling them.

```su
class Person {
    fun init(name) {
        this.name = name
    }

    fun greet() {
        print("Hello " + this.name)
    }
}

let person = Person("Sumangal")
person.greet()
```

The special method `init` is the constructor. `this` refers to the instance.
