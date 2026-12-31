# Project Setup

A SuLang project is simply a directory containing `.su` files. There is no
required build step or manifest file.

Recommended layout:

```
my-project/
├── main.su
├── lib/
│   └── utils.su
└── tests/
```

Run the entry point:

```bash
su main.su
```
