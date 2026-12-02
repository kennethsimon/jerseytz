# Commerce events

Order and operations commands store timeline and outbox events in the same transaction. The database relay enqueues pending IDs into BullMQ using the event ID as the job ID. The worker acknowledges an event idempotently. A failure leaves an unacknowledged database row eligible for retry. Events remain available in PostgreSQL for subsequent consumers. This phase does not send transactional customer notifications.

A separate bounded PostgreSQL sweep expires unpaid orders atomically with their reservations. The inventory expiry worker excludes reservations linked to orders and remains responsible for standalone reservations.
