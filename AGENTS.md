# AGENTS.md

## APIs

- React - https://react.dev/llms.txt
- Bun - https://bun.sh/llms.txt
- Elysia - https://elysiajs.com/llms.txt

## General

- Use TypeScript with strict typing. Avoid `any`, unsafe casts, and non-null assertions.
- Prefer simple, readable, maintainable code over abstractions.
- Follow existing project conventions and patterns.
- Keep functions and components small and focused.
- Prefer composition over inheritance.
- Use early returns to reduce nesting.
- Avoid duplication, premature optimization, and unnecessary dependencies.
- Do not introduce abstractions for single-use logic.

## Frontend: React

- Use functional components and hooks.
- **Avoid `useEffect`**. Prefer derived state, event handlers, render-time calculations, and declarative data fetching.
- Never use `useEffect` to synchronize derived state.
- Avoid unnecessary `useState`, `useMemo`, and `useCallback`.
- Keep state local. Lift it only when necessary.
- Prefer controlled components for forms.
- Never mutate state or props.
- Use semantic HTML and accessible components.
- Avoid unnecessary re-renders and prop drilling.
- Separate business logic from presentation when complexity warrants it.

## Backend: ElysiaJS

- Use Bun as the runtime and package manager.
- Use Elysia's built-in validation and type inference.
- Prefer `t` schemas for request and response validation.
- Use plugins and scoped modules to organize routes.
- Keep route handlers thin and business logic independent.
- Handle errors explicitly with appropriate HTTP status codes.
- Never trust client input. Validate at API boundaries.
- Prefer async/await and Bun-native APIs.
- Avoid unnecessary middleware and external dependencies.

## API & Data

- Maintain end-to-end type safety.
- Prefer Elysia Eden for typed frontend/backend communication.
- Define clear request and response contracts.
- Handle loading, empty, and error states explicitly.
- Never expose secrets or internal error details to clients.

## Tooling & Quality

- Use `bun` for installs, scripts, builds, and tests.
- Prefer `bunx` over `npx`.
- Format and lint using the project's configured tools.
- Write focused tests for business logic and critical behavior.
- Fix TypeScript, lint, and test errors before completing changes.
- Do not modify unrelated code or introduce unnecessary files.
- Never suppress errors or disable lint rules to bypass issues.
- NEVER allow comments. Code should be self-explanatory. Comments are only allowed for licensing, references, etc. Never to explain code.
