import { readConfig } from '../config/env'
import { createServices } from '../config/services'
import { Worker } from './runner'
import { closeIncidentReporting, startIncidentReporting } from '../monitoring'
import { reportSchemaStatus } from '../middleware/readiness'
import { log } from '../logging'
const config = readConfig()
startIncidentReporting(config)
const services = createServices(config),
  worker = new Worker(
    services.db,
    services.config,
    services.store,
    services.provider,
    services.metrics,
    services.editingProvider,
    services.guideProvider,
  )
await reportSchemaStatus(services.db)
const controller = new AbortController()
const stop = () => {
  worker.stop()
  controller.abort()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
log('worker.started', { workerId: worker.id })
try {
  await worker.run(controller.signal)
} finally {
  services.metrics.sink?.close?.()
  services.limits.close()
  await closeIncidentReporting()
  await services.db.close({ timeout: 5 })
  log('worker.stopped')
}
