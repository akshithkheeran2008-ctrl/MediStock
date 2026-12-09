import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { answerQuestion } from '../src/services/chatbot';
import { analyseAll } from '../src/services/index';
import { FACILITIES, MEDICINES, STOCK } from '../src/data/inventory';
import Chatbot from '../src/components/Chatbot.jsx';
import { AppProvider } from '../src/context/AppContext';

function chatData() {
  const analysis = analyseAll(STOCK);
  return { ...analysis, facilities: FACILITIES, medicines: MEDICINES };
}

describe('chatbot brain', () => {
  it('answers critical stockouts from engine data', () => {
    const answer = answerQuestion('What is critical today?', chatData());
    expect(answer).toContain('15 critical stockouts');
    expect(answer).toContain('Medicine X');
  });

  it('answers medicine status with days of cover', () => {
    const answer = answerQuestion('Medicine X status', chatData());
    expect(answer).toContain('Medicine X status');
    expect(answer).toContain('4.0 days cover (CRITICAL)');
  });

  it('answers facility status', () => {
    const answer = answerQuestion('Facility A status', chatData());
    expect(answer).toContain('critical');
    expect(answer).toContain('Pending transfers');
  });

  it('answers expiry, transfers and procurement', () => {
    const data = chatData();
    expect(answerQuestion('Which medicines expire soon?', data)).toContain('wastage risk');
    expect(answerQuestion('Show pending transfers', data)).toContain('23 transfers are pending');
    expect(answerQuestion('Procurement cost?', data)).toContain('procurement recommendations');
  });

  it('falls back helpfully for unknown questions', () => {
    expect(answerQuestion('blabla nonsense', chatData())).toContain('Try asking');
  });
});

describe('chatbot UI', () => {
  it('opens, answers a suggestion, and accepts typed questions', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => {
      root.render(
        <AppProvider>
          <Chatbot />
        </AppProvider>
      );
    });
    const openButton = el.querySelector('button[aria-label="Open MediStock Assistant chatbot"]');
    act(() => openButton.click());
    expect(el.querySelector('[role="dialog"]')).toBeTruthy();
    const suggestion = [...el.querySelectorAll('button')].find(
      (b) => b.textContent === 'What is critical today?'
    );
    act(() => suggestion.click());
    expect(el.textContent).toContain('15 critical stockouts');
    const input = el.querySelector('#medistock-chat-input');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    act(() => {
      setter.call(input, 'Medicine X status');
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    const send = el.querySelector('button[aria-label="Send message"]');
    act(() => send.click());
    expect(el.textContent).toContain('4.0 days cover');
    act(() => root.unmount());
  });
});
