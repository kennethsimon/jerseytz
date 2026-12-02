'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { commerceApi } from '../../lib/commerce-api';
import type { AccountOrder } from '../../lib/account/model';
import { accountHref } from '../../lib/account/routes';

export function AccountReturnsSection({
  orders,
  preview,
  create,
}: {
  orders: readonly AccountOrder[];
  preview: boolean;
  create: boolean;
}) {
  const orderOptions = preview
    ? orders.map(order => ({ id: order.reference, label: '#' + order.reference }))
    : orders.flatMap(order =>
        order.items
          .filter(item => order.returnableItemIds?.includes(item.id))
          .map(item => ({ id: item.id, label: '#' + order.reference + ' · ' + item.product.name })),
      );
  const [selectedOrder, setSelectedOrder] = useState(orderOptions[0]?.id ?? '');
  const [requests, setRequests] = useState<
    { id: string; status: string; orderItem: { title: string } }[]
  >([]);
  const [requestError, setRequestError] = useState('');
  const [pending, setPending] = useState(false);
  const [reason, setReason] = useState('wrong-size');
  const [explanation, setExplanation] = useState('');
  const [submitted, setSubmitted] = useState<string>();
  useEffect(() => {
    if (preview || create) return;
    let active = true;
    void commerceApi<typeof requests>('account/returns')
      .then(result => {
        if (active) setRequests(result);
      })
      .catch(() => {
        if (active) setRequestError('Return requests could not be loaded.');
      });
    return () => {
      active = false;
    };
  }, [preview, create]);

  if (create) {
    return (
      <section className="account-section">
        <header className="account-section-heading">
          <h2>Request a return</h2>
          <Link className="account-text" href={accountHref('returns', preview)}>
            Back to returns
          </Link>
        </header>
        {requestError && <p role="alert">{requestError}</p>}
        {submitted ? (
          <div className="account-state" role="status">
            <p>{submitted}</p>
            <Link className="account-text" href={accountHref('returns', preview)}>
              View my returns
            </Link>
          </div>
        ) : orderOptions.length ? (
          <form
            className="account-form"
            onSubmit={e => {
              e.preventDefault();
              if (preview) {
                setSubmitted(`Return request prepared for order #${selectedOrder}.`);
                return;
              }
              setPending(true);
              setRequestError('');
              void commerceApi<{ id: string }>('account/returns', 'POST', {
                orderItemId: selectedOrder,
                notes: reason + ': ' + explanation,
              })
                .then(() => setSubmitted('Your return request was submitted.'))
                .catch(error => setRequestError(error.message))
                .finally(() => setPending(false));
            }}
          >
            <label>
              Select order item
              <select value={selectedOrder} onChange={e => setSelectedOrder(e.target.value)}>
                {orderOptions.map(option => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Reason
              <select value={reason} onChange={e => setReason(e.target.value)}>
                <option value="wrong-size">Incorrect size</option>
                <option value="wrong-item">Incorrect item received</option>
                <option value="defective">Damaged or defective jersey</option>
                <option value="personalization-error">Personalization error</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>
              Additional details
              <textarea
                rows={3}
                required
                value={explanation}
                placeholder="Describe the issue and whether tags are attached"
                onChange={e => setExplanation(e.target.value)}
              />
            </label>
            <button type="submit" className="shopping-primary" disabled={pending}>
              Submit return request
            </button>
          </form>
        ) : (
          <div className="account-state">
            <p>You have no eligible orders for a return request yet.</p>
            <Link className="account-text" href="/shop">
              Explore jerseys
            </Link>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="account-section">
      <header className="account-section-heading">
        <h2>My returns</h2>
        <Link className="account-text" href={`${accountHref('returns', preview)}/new`}>
          Request a return
        </Link>
      </header>
      <div className="account-state">
        {requestError ? (
          <p role="alert">{requestError}</p>
        ) : requests.length ? (
          <ul>
            {requests.map(request => (
              <li key={request.id}>
                {request.orderItem.title} · {request.status.replaceAll('_', ' ')}
              </li>
            ))}
          </ul>
        ) : (
          <p>You have no active return requests.</p>
        )}
        <p style={{ marginTop: 6 }}>
          <Link className="account-text" href={`${accountHref('returns', preview)}/new`}>
            Start a return request
          </Link>{' '}
          ·{' '}
          <Link className="account-text" href="/returns">
            Read return information
          </Link>
        </p>
      </div>
    </section>
  );
}

export function AccountSupportSection({
  orders,
  preview,
  ticketId,
}: {
  orders: readonly AccountOrder[];
  preview: boolean;
  ticketId?: string;
}) {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('order-inquiry');
  const [orderRef, setOrderRef] = useState('');
  const [description, setDescription] = useState('');
  const [reply, setReply] = useState('');
  const [messages, setMessages] = useState<{ id: string; author: string; body: string }[]>([]);
  const [statusNote, setStatusNote] = useState('');

  if (ticketId) {
    return (
      <section className="account-section">
        <header className="account-section-heading">
          <h2>Support conversation · {ticketId}</h2>
          <Link className="account-text" href={accountHref('support', preview)}>
            Back to support
          </Link>
        </header>
        <div style={{ display: 'grid', gap: 10 }}>
          {messages.map(m => (
            <div key={m.id} className="account-state">
              <strong>{m.author}</strong>
              <p>{m.body}</p>
            </div>
          ))}
          {!messages.length && (
            <p className="account-muted">
              Only customer-visible messages appear here. Internal staff notes are never exposed.
            </p>
          )}
          <form
            className="account-form"
            onSubmit={e => {
              e.preventDefault();
              if (!reply.trim()) return;
              setMessages(p => [
                ...p,
                { id: crypto.randomUUID(), author: 'You', body: reply.trim() },
              ]);
              setReply('');
              setStatusNote('Reply added to this development conversation preview.');
            }}
          >
            <label>
              Write a reply
              <textarea rows={3} value={reply} onChange={e => setReply(e.target.value)} />
            </label>
            <button type="submit" className="shopping-primary">
              Send reply
            </button>
            {statusNote && <p role="status">{statusNote}</p>}
          </form>
        </div>
      </section>
    );
  }

  return (
    <section className="account-section">
      <header className="account-section-heading">
        <h2>Help &amp; support</h2>
        <Link className="account-text" href="/help">
          Visit Help Center
        </Link>
      </header>
      {statusNote && (
        <div className="account-state" role="status">
          <p>{statusNote}</p>
        </div>
      )}
      <form
        className="account-form"
        onSubmit={e => {
          e.preventDefault();
          if (!subject.trim() || !description.trim()) return;
          setStatusNote(
            preview
              ? `Support request "${subject}" recorded in development preview. No external email or SMS notification was sent.`
              : 'Live support submission requires an authenticated customer session.',
          );
          setSubject('');
          setDescription('');
        }}
      >
        <label>
          Subject
          <input
            required
            maxLength={160}
            value={subject}
            placeholder="How can we help?"
            onChange={e => setSubject(e.target.value)}
          />
        </label>
        <label>
          Category
          <select value={category} onChange={e => setCategory(e.target.value)}>
            <option value="order-inquiry">Order inquiry</option>
            <option value="payment-issue">Payment issue</option>
            <option value="delivery-issue">Delivery issue</option>
            <option value="incorrect-size">Sizing / exchange</option>
            <option value="personalization-issue">Personalization question</option>
            <option value="general-inquiry">General inquiry</option>
          </select>
        </label>
        {orders.length > 0 && (
          <label>
            Related order (optional)
            <select value={orderRef} onChange={e => setOrderRef(e.target.value)}>
              <option value="">None</option>
              {orders.map(o => (
                <option key={o.reference} value={o.reference}>
                  #{o.reference}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Message
          <textarea
            required
            rows={4}
            value={description}
            onChange={e => setDescription(e.target.value)}
          />
        </label>
        <button type="submit" className="shopping-primary">
          Submit support request
        </button>
      </form>
    </section>
  );
}
