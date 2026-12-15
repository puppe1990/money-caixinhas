import { createFileRoute } from '@tanstack/react-router'

import { db } from '#/db'
import { handleApiV1 } from '#/lib/api-v1'

async function apiV1Handler({ request }: { request: Request }) {
  return handleApiV1(request, db)
}

export const Route = createFileRoute('/api/v1/$')({
  server: {
    handlers: {
      GET: apiV1Handler,
      POST: apiV1Handler,
      PATCH: apiV1Handler,
      DELETE: apiV1Handler,
    },
  },
})
