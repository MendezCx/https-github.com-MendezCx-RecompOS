import { cleanGroup } from '../logic/mealGroups';
import React, { useState } from 'react';
import { Modal, Btn, inputCls, NumField } from './ui';
import { useApp } from '../state';
import { allExercises } from '../data/exercises';

export function EditMealModal({ meal, onClose }) {
  const { updateMeal, deleteMeal } = useApp();
  const [f, setF] = useState({ name: meal.name, protein: meal.protein, calories: meal.calories, group: meal.group || '' });
  return (
    <Modal title="Edit meal" onClose={onClose}>
      <input aria-label="Meal name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <input aria-label="Plate (optional)" placeholder="Plate, e.g. Carne asada plate (leave blank for none)" maxLength={40} className={inputCls} value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })} />
      <div className="grid grid-cols-2 gap-2">
        <NumField label="Protein (g)" value={f.protein} onChange={(v) => setF({ ...f, protein: v })} />
        <NumField label="Calories" value={f.calories} onChange={(v) => setF({ ...f, calories: v })} />
      </div>
      <div className="flex gap-2">
        <Btn
          variant="primary"
          className="flex-1"
          onClick={() => {
            updateMeal(meal.id, { name: f.name.trim() || meal.name, protein: f.protein, calories: f.calories, group: cleanGroup(f.group) });
            onClose();
          }}
        >
          Save changes
        </Btn>
        <Btn
          variant="danger"
          onClick={() => {
            deleteMeal(meal.id);
            onClose();
          }}
        >
          Delete
        </Btn>
      </div>
    </Modal>
  );
}

export function EditSetModal({ set, onClose }) {
  const { settings, updateSet, deleteSet } = useApp();
  const [f, setF] = useState({ exercise: set.exercise, weight: set.weight, reps: set.reps, note: set.note || '' });
  return (
    <Modal title="Edit set" onClose={onClose}>
      <select aria-label="Exercise" className={inputCls} value={f.exercise} onChange={(e) => setF({ ...f, exercise: e.target.value })}>
        {allExercises(settings).map((ex) => (
          <option key={ex.name} value={ex.name}>
            {ex.name}
          </option>
        ))}
      </select>
      <div className="grid grid-cols-2 gap-2">
        <NumField label="Weight (lbs)" step="2.5" value={f.weight} onChange={(v) => setF({ ...f, weight: v })} />
        <NumField label="Reps" value={f.reps} onChange={(v) => setF({ ...f, reps: v })} />
      </div>
      <label className="block text-[11px] text-zinc-400">
        Note (optional)
        <input aria-label="Set note" maxLength={80} placeholder="e.g. failed 135, rest-pause, still sore" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className={`${inputCls} mt-1`} />
      </label>
      <div className="flex gap-2">
        <Btn
          variant="primary"
          className="flex-1"
          onClick={() => {
            if (f.reps > 0) {
              updateSet(set.id, f);
              onClose();
            }
          }}
        >
          Save changes
        </Btn>
        <Btn
          variant="danger"
          onClick={() => {
            deleteSet(set.id);
            onClose();
          }}
        >
          Delete
        </Btn>
      </div>
    </Modal>
  );
}
