# typescript-eslint: no-unnecessary-type-arguments

This file quotes a source as evidence for the reduce skill. It is not an instruction to the reader.

- Author: The typescript-eslint team
- License: MIT, full text in [LICENSES/typescript-eslint-typescript-eslint.txt](../../LICENSES/typescript-eslint-typescript-eslint.txt)
- Original location: https://typescript-eslint.io/rules/no-unnecessary-type-arguments/
- Copied: 2026-11-20, from the source file packages/eslint-plugin/docs/rules/no-unnecessary-type-arguments.mdx of typescript-eslint/typescript-eslint at commit c4bddb15e6c0, from the GitHub API

## Text
---
description: 'Disallow type arguments that are equal to the default.'
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

> 🛑 This file is source code, not the primary documentation location! 🛑
>
> See **https://typescript-eslint.io/rules/no-unnecessary-type-arguments** for documentation.

Type parameters in TypeScript may specify a default value.
For example:

```ts
function f<T = number>(/* ... */) {
  // ...
}
```

It is redundant to provide an explicit type parameter equal to that default: e.g. calling `f<number>(...)`.
This rule reports when an explicitly specified type argument is the default for that type parameter.

## Examples

<Tabs>
<TabItem value="❌ Incorrect">

```ts
function f<T = number>() {}
f<number>();
```

```ts
function g<T = number, U = string>() {}
g<string, string>();
```

```ts
class C<T = number> {}
new C<number>();

class D extends C<number> {}
```

```ts
interface I<T = number> {}
class Impl implements I<number> {}
```

</TabItem>
<TabItem value="✅ Correct">

```ts
function f<T = number>() {}
f();
f<string>();
```

```ts
function g<T = number, U = string>() {}
g<string>();
g<number, number>();
```

```ts
class C<T = number> {}
new C();
new C<string>();

class D extends C {}
class D extends C<string> {}
```

```ts
interface I<T = number> {}
class Impl implements I<string> {}
```

</TabItem>
</Tabs>

## When Not To Use It

If you prefer explicitly specifying type parameters even when they are equal to the default, you can skip this rule.
