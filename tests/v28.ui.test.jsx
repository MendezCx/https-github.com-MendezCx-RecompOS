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
import { VIEW_KEY } from '../src/logic/viewState';

const T = todayStr();
const seed = (days = {}, settings = {}) => localStorage.setItem('recompos_v3', JSON.stringify(normalizeStore({ days, settings })));
const saved = () => JSON.parse(localStorage.getItem('recompos_v3'));
const go = (name) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}$`) }));
const openPicker = () => fireEvent.click(screen.getByRole('button', { name: 'Exercise' }));

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

describe('quick log picker on screen', () => {
  it('starts closed and opens to search, pinned, most used and collapsed groups', () => {
    seed({ [addDays(T, -2)]: { ...emptyDay(), sets: [{ id: 'a', exercise: 'Bench Press', group: 'Chest', weight: 100, reps: 8, volume: 800 }] } });
    render(<App />);
    go('Workout');
    expect(screen.queryByLabelText('Search exercises')).toBeNull();
    openPicker();
    expect(screen.getByLabelText('Search exercises')).toBeTruthy();
    expect(screen.getByText('Most used (60 days)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Seated Cable Row (Back)' })).toBeNull(); // Back is collapsed
    fireEvent.click(screen.getByRole('button', { name: /^Back/ }));
    expect(screen.getByRole('button', { name: 'Seated Cable Row (Back)' })).toBeTruthy();
  });

  it('searching shows matches and hides the sections', () => {
    render(<App />);
    go('Workout');
    openPicker();
    fireEvent.change(screen.getByLabelText('Search exercises'), { target: { value: 'row' } });
    expect(screen.getByRole('button', { name: 'Seated Cable Row (Back)' })).toBeTruthy();
    expect(screen.queryByText('Most used (60 days)')).toBeNull();
  });

  it('pinning saves to your settings and shows the exercise under Pinned', () => {
    render(<App />);
    go('Workout');
    openPicker();
    fireEvent.click(screen.getAllByRole('button', { name: /^Legs/ }).find((b) => b.getAttribute('aria-expanded') !== null));
    fireEvent.click(screen.getByRole('button', { name: 'Pin Leg Curl' }));
    expect(saved().settings.pinnedExercises).toEqual(['Leg Curl']);
    expect(screen.getByText('Pinned')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Unpin Leg Curl' }));
    expect(saved().settings.pinnedExercises).toEqual([]);
  });

  it('choosing an exercise sets it for the quick log', () => {
    render(<App />);
    go('Workout');
    openPicker();
    fireEvent.change(screen.getByLabelText('Search exercises'), { target: { value: 'Deadlift' } });
    fireEvent.click(screen.getByRole('button', { name: 'Deadlift (Back)' }));
    expect(screen.getByRole('button', { name: 'Exercise' }).textContent).toContain('Deadlift');
  });
});

describe('best set on each exercise', () => {
  it('shows your heaviest set for the lift on its exercise card', () => {
    seed({
      [addDays(T, -7)]: { ...emptyDay(), sets: [{ id: 'a', exercise: 'Bench Press', group: 'Chest', weight: 80, reps: 10, volume: 800 }] },
      [T]: { ...emptyDay(), templateId: 'tpl-push-a', splitFocus: 'Push A' }
    });
    render(<App />);
    go('Workout');
    expect(screen.getByText(/Best: 80 × 10/)).toBeTruthy();
  });
});

describe('the place you were in is remembered', () => {
  it('reopening the app returns to the tab you were on', () => {
    localStorage.setItem(VIEW_KEY, JSON.stringify({ tab: 'workout', scrollY: 0 }));
    render(<App />);
    expect(screen.getByRole('button', { name: 'Workout' }).className).toMatch(/text-emerald-400/);
  });
  it('switching tabs saves the tab', () => {
    render(<App />);
    go('Progress');
    expect(JSON.parse(localStorage.getItem(VIEW_KEY)).tab).toBe('progress');
  });
  it('a damaged view record opens the dashboard', () => {
    localStorage.setItem(VIEW_KEY, 'garbage');
    render(<App />);
    expect(screen.getByRole('button', { name: 'Dashboard' }).className).toMatch(/text-emerald-400/);
  });
});
