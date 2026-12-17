import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';

vi.mock('@capacitor/camera', () => ({
  Camera: { getPhoto: vi.fn(async () => ({ base64String: 'AAAA', format: 'jpeg' })) },
  CameraResultType: { Base64: 'base64' },
  CameraSource: { Prompt: 'PROMPT', Camera: 'CAMERA', Photos: 'PHOTOS' }
}));
vi.mock('../src/photos', () => ({ savePhoto: vi.fn(async () => {}), loadPhoto: vi.fn(async () => ''), removePhoto: vi.fn(async () => {}) }));
vi.mock('../src/exporter', () => ({ saveAndShare: vi.fn(async () => {}) }));

import App from '../src/App.jsx';
import { todayStr, normalizeStore, emptyDay } from '../src/storage';

const T = todayStr();
const meal = (id, name, o = {}) => ({ id, name, protein: 20, calories: 200, carbs: 10, fats: 5, time: '12:00 PM', ...o });
const seed = (meals = [], settings = {}, foods = undefined) =>
  localStorage.setItem('recompos_v3', JSON.stringify(normalizeStore({ days: { [T]: { ...emptyDay(), meals } }, settings, ...(foods ? { foods } : {}) })));
const saved = () => JSON.parse(localStorage.getItem('recompos_v3'));
const go = (name) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}$`) }));

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

describe('carbs and fats', () => {
  it('the Dashboard shows carbs and fats with no goal set: totals only', () => {
    seed([meal('a', 'Eggs'), meal('b', 'Rice', { carbs: 45, fats: 1 })]);
    render(<App />);
    expect(screen.getByText('Carbs').parentElement.textContent).toMatch(/55g/);
    expect(screen.getByText('Fats').parentElement.textContent).toMatch(/6g/);
    expect(screen.getByText('Carbs').parentElement.textContent).not.toMatch(/left/);
  });
  it('with a goal the Dashboard shows what is left, and how far over', () => {
    seed([meal('a', 'Rice', { carbs: 150 })], { carbGoal: 200, fatGoal: 40 });
    render(<App />);
    expect(screen.getByText('Carbs').parentElement.textContent).toMatch(/50g left of 200g/);
    seed([meal('a', 'Rice', { carbs: 250 })], { carbGoal: 200 });
    cleanup();
    render(<App />);
    expect(screen.getByText('Carbs').parentElement.textContent).toMatch(/50g over 200g/);
  });
  it('Nutrition shows carbs and fats only once a goal is set', () => {
    seed([meal('a', 'Eggs')]);
    render(<App />);
    go('Nutrition');
    expect(screen.queryByText(/\dg C/)).toBeNull();
    cleanup();
    seed([meal('a', 'Eggs')], { fatGoal: 60 });
    render(<App />);
    go('Nutrition');
    expect(screen.getAllByText(/10g C • 5g F/).length).toBeGreaterThan(0);
  });
  it('goals can be set in Settings and are saved', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.change(screen.getByText('Carb goal (g, 0 = none)').querySelector('input'), { target: { value: '180' } });
    expect(saved().settings.carbGoal).toBe(180);
  });
});

describe('the macro gap card', () => {
  it('is called Macro gap, and shows a carb gap once a carb goal exists', () => {
    seed([meal('a', 'Eggs', { protein: 40, carbs: 30 })], { carbGoal: 100 });
    render(<App />);
    go('Nutrition');
    expect(screen.getByText('Macro gap')).toBeTruthy();
    expect(screen.getByText(/Carbs: 70g left of 100g goal/)).toBeTruthy();
  });
  it('the quick-add list can be changed: add a food, then remove it', () => {
    const foods = [
      { id: 'f1', kind: 'food', name: 'Greek Yogurt', protein: 14, calories: 90, carbs: 5, fats: 0, uses: 3, lastUsed: T },
      { id: 'f2', kind: 'food', name: 'Whey Shake', protein: 24, calories: 120, carbs: 3, fats: 1, uses: 2, lastUsed: T }
    ];
    seed([meal('a', 'Eggs')], {}, foods);
    render(<App />);
    go('Nutrition');
    fireEvent.change(screen.getByLabelText('Add a food to quick add'), { target: { value: 'f2' } });
    expect(saved().settings.quickAddIds).toEqual(['f2']);
    fireEvent.click(screen.getByLabelText('Remove Whey Shake from quick add'));
    expect(saved().settings.quickAddIds).toEqual([]);
  });
});

describe('plates', () => {
  it('meals that share a plate name collapse into one row with a total', () => {
    seed([meal('a', 'Beef', { group: 'Carne asada plate' }), meal('b', 'Eggs', { group: 'Carne asada plate', protein: 10, calories: 100 }), meal('c', 'Apple')]);
    render(<App />);
    go('Nutrition');
    const plate = screen.getByRole('button', { name: /Carne asada plate/ });
    expect(plate.textContent).toMatch(/2 items/);
    expect(plate.textContent).toMatch(/30g P/);
    expect(plate.textContent).toMatch(/300 kcal/);
    expect(screen.getAllByText('Apple').length).toBeGreaterThan(0);
    expect(plate.getAttribute('aria-expanded')).toBe('false'); // collapsed: its foods are hidden until opened
  });
  it('a plate opens to show each food', () => {
    seed([meal('a', 'Beef', { group: 'Lunch plate' }), meal('b', 'Eggs', { group: 'Lunch plate' })]);
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByRole('button', { name: /Lunch plate/ }));
    expect(screen.getAllByText('Beef').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Eggs').length).toBeGreaterThan(0);
  });
  it('Group as plate names the plate, defaulting to Meal 1, and groups the selected meals', () => {
    seed([meal('a', 'Beef'), meal('b', 'Eggs')]);
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByLabelText('Select Beef'));
    fireEvent.click(screen.getByLabelText('Select Eggs'));
    fireEvent.click(screen.getByText('Group as plate'));
    expect(screen.getByLabelText('Plate name').value).toBe('Meal 1');
    fireEvent.change(screen.getByLabelText('Plate name'), { target: { value: 'Carne asada plate' } });
    fireEvent.click(screen.getByText('Group them'));
    expect(saved().days[T].meals.map((m) => m.group)).toEqual(['Carne asada plate', 'Carne asada plate']);
  });
  it('the Meal 2 default skips a name already used today', () => {
    seed([meal('a', 'Beef', { group: 'Meal 1' }), meal('b', 'Eggs'), meal('c', 'Rice')]);
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByLabelText('Select Eggs'));
    fireEvent.click(screen.getByLabelText('Select Rice'));
    fireEvent.click(screen.getByText('Group as plate'));
    expect(screen.getByLabelText('Plate name').value).toBe('Meal 2');
  });
  it('a plate can be renamed or removed from a meal in its edit form', () => {
    seed([meal('a', 'Beef', { group: 'Lunch plate' })]);
    render(<App />);
    go('Nutrition');
    fireEvent.click(screen.getByRole('button', { name: /Lunch plate/ }));
    fireEvent.click(screen.getByLabelText('Edit Beef'));
    const modal = screen.getByText('Edit meal').closest('div.bg-zinc-900') || document.body;
    fireEvent.change(within(modal).getByLabelText('Plate (optional)'), { target: { value: '' } });
    fireEvent.click(within(modal).getByText('Save changes'));
    expect(saved().days[T].meals[0].group).toBe('');
  });
});
