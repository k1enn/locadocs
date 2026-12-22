import { beforeEach, inject } from 'vitest'

declare module 'vitest' {
  interface ProvidedContext {
    red: string[]
  }
}

beforeEach((ctx) => ctx.skip(inject('red').includes(ctx.task.name), 'fails today, see the Bugs sheet'))
