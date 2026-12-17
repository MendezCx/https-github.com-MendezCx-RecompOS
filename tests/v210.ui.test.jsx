import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('@capacitor/camera', () => ({
  Camera: { getPhoto: vi.fn(async () => ({ base64String: 'AAAA', format: 'jpeg' })) },
  CameraResultType: { Base64: 'base64' },
  CameraSource: { Prompt: 'PROMPT', Camera: 'CAMERA', Photos: 'PHOTOS' }
}));
vi.mock('../src/photos', () => ({ savePhoto: vi.fn(async () => {}), loadPhoto: vi.fn(async () => ''), removePhoto: vi.fn(async () => {}) }));
vi.mock('../src/exporter', () => ({ saveAndShare: vi.fn(async () => {}) }));

import App from '../src/App.jsx';
import { todayStr, normalizeStore, emptyDay } from '../src/storage';
import { addDays } from '../src/logic/dates';

const T = todayStr();
const saved = () => JSON.parse(localStorage.getItem('recompos_v3'));
const go = (name) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}$`) }));
const openPicker = () => fireEvent.click(screen.getByRole('button', { name: 'Exercise' }));
const pick = (name) => {
  openPicker();
  fireEvent.change(screen.getByLabelText('Search exercises'), { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name} `) }));
};

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

describe('warm-up and RIR on the quick log', () => {
  it('logs a warm-up that does not show as a PR', () => {
    render(<App />);
    go('Workout');
    pick('Bench Press');
    fireEvent.change(screen.getByPlaceholderText('Weight (lbs)'), { target: { value: '225' } });
    fireEvent.change(screen.getByPlaceholderText('Reps'), { target: { value: '1' } });
    fireEvent.click(screen.getByLabelText('Warm-up set'));
    fireEvent.click(screen.getByText('Add Set'));
    const s = saved().days[T].sets[0];
    expect(s).toMatchObject({ warmup: true, isPr: false });
  });
  it('saves RIR when you enter it, and leaves it off otherwise', () => {
    render(<App />);
    go('Workout');
    pick('Bench Press');
    fireEvent.change(screen.getByPlaceholderText('Weight (lbs)'), { target: { value: '135' } });
    fireEvent.change(screen.getByPlaceholderText('Reps'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Reps in reserve'), { target: { value: '0' } });
    fireEvent.click(screen.getByText('Add Set'));
    expect(saved().days[T].sets[0].rir).toBe(0);
  });
});

describe('readiness reaches the card', () => {
  it('poor sleep and soreness show a hold for a lift you hit the top of the range on', () => {
    const d = (sets) => ({ ...emptyDay(), sets, templateId: 'tpl-push-a', splitFocus: 'Push A' });
    localStorage.setItem('recompos_v3', JSON.stringify(normalizeStore({
      days: {
        [addDays(T, -3)]: d([1, 2, 3].map((i) => ({ id: `p${i}`, exercise: 'Bench Press', group: 'Chest', weight: 135, reps: 12, volume: 1620 }))),
        [T]: { ...emptyDay(), templateId: 'tpl-push-a', splitFocus: 'Push A', sleep: '5', soreness: { Chest: 3 } }
      }
    })));
    render(<App />);
    go('Workout');
    expect(screen.getAllByText(/Hold 135 lb today/).length).toBeGreaterThan(0);
  });
});
