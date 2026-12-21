import { isPuzzleDate, localDateKey } from './archive.ts';

const FORM_ENDPOINT = 'https://formspree.io/f/xljnpzkr';

const dialog = document.querySelector<HTMLDialogElement>('#feedback')!;
const form = document.querySelector<HTMLFormElement>('#feedback-form')!;
const message = document.querySelector<HTMLTextAreaElement>('#feedback-message')!;
const send = document.querySelector<HTMLButtonElement>('#feedback-send')!;
const status = document.querySelector<HTMLElement>('#feedback-status')!;
const result = document.querySelector<HTMLElement>('#result')!;
const resultMessage = document.querySelector<HTMLElement>('#result-message')!;
const game = document.querySelector<HTMLElement>('#game')!;
let sending = false;

const configured = /^https:\/\/formspree\.io\/f\/[a-zA-Z0-9]+$/.test(FORM_ENDPOINT);

function openFeedback(): void {
  if (!dialog.open) dialog.showModal();
}

document
  .querySelector<HTMLButtonElement>('#feedback-open')!
  .addEventListener('click', openFeedback);
document
  .querySelector<HTMLButtonElement>('#feedback-result')!
  .addEventListener('click', openFeedback);

function puzzleContext(): { puzzle: string; outcome: string } {
  const params = new URLSearchParams(window.location.search);
  const date = params.get('draft') ?? params.get('puzzle');
  return {
    puzzle: isPuzzleDate(date) ? date : localDateKey(),
    outcome: game.hidden
      ? 'Not started'
      : result.hidden
        ? 'In progress'
        : resultMessage.textContent?.trim() || 'Finished',
  };
}

function setStatus(text: string, kind: 'error' | 'success' | 'info' = 'info'): void {
  status.textContent = text;
  status.dataset.kind = kind;
}

send.disabled = !configured;
if (!configured) setStatus('Feedback is not connected yet.', 'info');

message.addEventListener('input', () => {
  message.setCustomValidity('');
  if (configured && !sending) setStatus('');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (sending || !configured) return;
  const text = message.value.trim();
  if (!text) {
    message.setCustomValidity('Please enter some feedback.');
    message.reportValidity();
    return;
  }

  const data = new FormData();
  data.set('message', text);
  const context = puzzleContext();
  data.set('puzzle', context.puzzle);
  data.set('outcome', context.outcome);

  sending = true;
  send.disabled = true;
  message.readOnly = true;
  send.textContent = 'Sending…';
  setStatus('Sending your feedback…');

  try {
    const response = await fetch(FORM_ENDPOINT, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: data,
    });
    if (!response.ok) throw new Error('Submission failed');
    form.reset();
    setStatus('Thanks for helping improve GEEZLE!', 'success');
  } catch {
    setStatus('Could not send feedback. Your message is still here — please try again.', 'error');
  } finally {
    sending = false;
    send.disabled = false;
    message.readOnly = false;
    send.textContent = 'Send feedback';
  }
});
