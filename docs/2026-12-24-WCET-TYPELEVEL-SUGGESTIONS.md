# WCET and type-level suggestions for the image platform

Kind: suggestions, no code changed. Written against fpr-image-platform
`main` at `f8291e9` (23 December 2026, 11:05 PM AEDT), which was still
`origin/main` when this page was written. `fpr.toml` asks for fpr `0.24.0`.
Nothing here is a decision. Each item is a place where a type-level
invariant (a refined type) or a function precondition could be applied, for
Jack to accept, change or drop. No WCET site was found: WCET bounds RV32
builtin-profile images, and this is a hosted service.

The shared limits (where refined types may appear, record fields, public API
changes, what WCET bounds) are in fprisc's page
`docs/2026-12-24-WCET-TYPELEVEL-SUGGESTIONS.md`, in the matching fprisc pull
request.

## 1. Method

Read each site on `f8291e9`. The platform was not built or run, and no probe
was run for this page.

## 2. Suggested sites

### 2.1 `src/crypto.fpr:19-20`, `power`

```
power : Int -> Int -> Int -> Int .
power b e m = powerGo (b % m) e 1 m 256.
```

- **Today:** the modulus `m` has no `NonZero` requirement, and `power`
  computes `b % m` at once. In fprisc, `mod`, `quot` and `rem` take
  `(b : NonZero)` (`std/math.fpr:46-65`).
- **Suggestion:** `m : NonZero`, fprisc's refinement `b != 0`.
- **Would catch:** a zero modulus at the call.
- **Caveats:** the callers found pass the constant `p` (`inverse`, line 28),
  so the gain is small unless `power` gets other callers. What `%` does
  with a zero divisor was not run.

### 2.2 `src/image_header.fpr:13-21`, `ImageInfo`

```
ImageInfo = Record {
  format : String,
  ...
  width : Int,
  height : Int,
```

- **Today:** `ImageInfo` is a record. `checkBounds` (lines 65-71) refuses
  non-positive dimensions, dimensions over `maxDimension`, too many pixels
  and too many bytes.
- **Suggestion:** none that applies today. Record fields cannot be refined in
  1.0. A constructor type could carry refined `width` and `height`, but that
  changes the shape of `ImageInfo` for every user.
- **Listed** so the limit is recorded, not as a change to make.

### 2.3 `src/app.fpr:78`, `perPage`

```
perPage = clampRange 1 96 (paramIntOr "per_page" defaultPerPage params);
```

- **Today:** `perPage` is clamped to 1..96 where it is read from the query.
- **Suggestion:** a `PageSize` refinement (1..96) on functions that take
  `perPage`, such as `galleryView` (line 737).
- **Would document:** the range in the signature. It would catch little,
  because the only source found is already clamped.

## 3. Sites that already use these features

None found: a search of `src/` found no `Refine` declaration and no
  `require (...)` precondition. The search for `require` does match the
  record field `requireAlpha` (`src/search.fpr:39`), which is unrelated.
