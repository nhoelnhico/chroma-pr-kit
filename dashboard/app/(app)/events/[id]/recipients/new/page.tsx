import Link from 'next/link'
import { getEvent } from '../../data'
import { RecipientForm } from '../recipient-form'

export default async function NewRecipientPage({ params }: { params: Promise<{ id: string }> }) {
  const event = await getEvent((await params).id)
  return (
    <>
      <nav className="crumbs small"><Link href={`/events/${event.id}`}>← {event.name}</Link></nav>
      <h1>Add recipient</h1>
      <RecipientForm eventId={event.id} recipient={null} />
    </>
  )
}
