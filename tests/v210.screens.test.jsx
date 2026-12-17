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
const seed = (days = {}, settings = {}) => localStorage.setItem('recompos_v3', JSON.stringify(normalizeStore({ days, settings })));
const go = (name) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}$`) }));
const set = (exercise, w, r, group = 'Chest') => ({ id: Math.random().toString(36).slice(2), exercise, group, weight: w, reps: r, volume: w * r });

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

describe('Dashboard: deload card, suggestions and week in review', () => {
  it('a new app shows no deload card, and only the protein prompt for today', () => {
    render(<App />);
    expect(screen.queryByLabelText('Deload check')).toBeNull();
    expect(screen.getByText(/Week in review/)).toBeTruthy();
    expect(screen.getByText('130 g protein to your floor')).toBeTruthy();
  });
  it('shows a deload card with its reasons once the checks say so', () => {
    const days = {};
    ['Bench Press', 'Leg Curl'].forEach((ex, j) => [135, 140, 145, 140, 140, 140, 140].forEach((w, i) => {
      const k = `2026-11-${String(20 + i).padStart(2, '0')}`;
      days[k] = { ...emptyDay(), ...(days[k] || {}), sets: [...((days[k] && days[k].sets) || []), set(ex, w + j, 8)] };
    }));
    days[addDays(T, -2)] = { ...emptyDay(), sets: [set('Bench Press', 140, 8)] };
    days[addDays(T, -1)] = { ...emptyDay(), sets: [set('Bench Press', 140, 8)] };
    days[T] = { ...emptyDay(), sets: [set('Bench Press', 140, 8)] };
    seed(days);
    render(<App />);
    const card = screen.getByLabelText('Deload check');
    expect(card.textContent).toMatch(/Consider a lighter week|consider/i);
    expect(card.textContent).toMatch(/2 lifts stalled/);
    expect(card.textContent).toMatch(/Advice only/);
  });
  it('shows a suggestion with its reason when protein is still short today', () => {
    seed({ [T]: { ...emptyDay(), meals: [{ id: 'a', name: 'Eggs', protein: 40, calories: 300, carbs: 0, fats: 0, time: '' }] } }, { proteinFloor: 130 });
    render(<App />);
    expect(screen.getByText('advice only')).toBeTruthy();
    expect(screen.getByText('90 g protein to your floor')).toBeTruthy();
    expect(screen.getByText(/You have logged 40 g of 130 g today/)).toBeTruthy();
  });
  it('the week in review lists the local numbers', () => {
    seed({ [T]: { ...emptyDay(), sets: [set('Bench Press', 135, 8)], meals: [{ id: 'a', name: 'x', protein: 130, calories: 1800, carbs: 0, fats: 0, time: '' }] } });
    render(<App />);
    expect(screen.getByText(/Training: 1 session this week/)).toBeTruthy();
    expect(screen.getByText(/Protein: 130 g a day/)).toBeTruthy();
  });
  it('Explain with Gemini is offered only when a key is set', () => {
    seed({ [T]: { ...emptyDay(), sets: [set('Bench Press', 135, 8)] } });
    render(<App />);
    expect(screen.getByText(/Add a Gemini key to get a plain-language version/)).toBeTruthy();
    cleanup();
    localStorage.setItem('gemini_api_key', 'k');
    render(<App />);
    expect(screen.getByText('Explain this week with Gemini')).toBeTruthy();
  });
});

describe('Progress: patterns card', () => {
  it('says it needs more days when there is little data', () => {
    render(<App />);
    go('Progress');
    go('Review');
    expect(screen.getByText('Patterns in your data')).toBeTruthy();
    expect(screen.getByText(/Log at least 10 days/)).toBeTruthy();
  });
  it('shows the caution line that patterns are not causes', () => {
    render(<App />);
    go('Progress');
    go('Review');
    expect(screen.getByText(/They do not prove cause/)).toBeTruthy();
  });
});

describe('Settings: rest timer alerts', () => {
  it('the choice is visible and defaults to in the app only', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Edit'));
    expect(screen.getByLabelText('Rest timer alerts').value).toBe('app');
  });
});
