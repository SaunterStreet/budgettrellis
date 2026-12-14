'use client';

import { useState } from 'react';
import { submitContactMessage } from '@/app/actions/contact';

export function ContactForm() {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');

  if (state === 'sent') {
    return (
      <p
        role="status"
        className="mt-8 rounded-card border border-brand bg-ok/15 p-5 font-medium text-brand-strong"
      >
        Thanks — your message is in our inbox. We usually reply within a couple of days.
      </p>
    );
  }

  return (
    <form
      className="mt-8 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setState('sending');
        const result = await submitContactMessage({ name, email, message });
        setState(result.ok ? 'sent' : 'error');
      }}
    >
      <div>
        <label htmlFor="contact-name" className="mb-1 block text-sm font-medium">
          Name
        </label>
        <input
          id="contact-name"
          required
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-lg border border-line-soft bg-surface px-3 py-2 focus:border-brand focus:outline-none"
        />
      </div>
      <div>
        <label htmlFor="contact-email" className="mb-1 block text-sm font-medium">
          Email
        </label>
        <input
          id="contact-email"
          type="email"
          required
          maxLength={200}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-lg border border-line-soft bg-surface px-3 py-2 focus:border-brand focus:outline-none"
        />
      </div>
      <div>
        <label htmlFor="contact-message" className="mb-1 block text-sm font-medium">
          Message
        </label>
        <textarea
          id="contact-message"
          required
          rows={5}
          maxLength={4000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="w-full rounded-lg border border-line-soft bg-surface px-3 py-2 focus:border-brand focus:outline-none"
        />
      </div>
      {state === 'error' ? (
        <p role="alert" className="text-sm font-medium text-danger-warm">
          Something went wrong — please email us directly instead.
        </p>
      ) : null}
      <button
        type="submit"
        disabled={state === 'sending'}
        className="rounded-full bg-brand-strong px-6 py-2.5 font-semibold text-page transition hover:bg-brand disabled:opacity-50"
      >
        {state === 'sending' ? 'Sending…' : 'Send message'}
      </button>
    </form>
  );
}
