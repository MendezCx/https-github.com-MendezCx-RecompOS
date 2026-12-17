import React, { useState } from 'react';
import { Segmented } from '../components/ui';
import { CheckIn, WeightTrend, WeeklyReport, ScoreCard, AdaptiveCard, RecoveryCard, ProteinCalendar, PhotosCard } from '../components/ProgressParts';
import { RecompReviewCard } from '../components/ReviewParts';
import { CorrelationsCard } from '../components/ReviewParts';
import { MeasurementsCard } from '../components/BodyParts';
import { LiftProgressCard, MuscleCard } from '../components/TrainingParts';

// One long page became four sections. Body opens first because the daily check-in lives there.
const SECTIONS = [
  { id: 'review', label: 'Review' },
  { id: 'body', label: 'Body' },
  { id: 'training', label: 'Training' },
  { id: 'nutrition', label: 'Intake' }
];

export default function Progress() {
  const [section, setSection] = useState('body');
  return (
    <>
      <Segmented options={SECTIONS} value={section} onChange={setSection} />
      {section === 'review' && (
        <>
          <RecompReviewCard />
          <CorrelationsCard />
          <WeeklyReport />
          <ScoreCard />
          <AdaptiveCard />
        </>
      )}
      {section === 'body' && (
        <>
          <CheckIn />
          <WeightTrend />
          <MeasurementsCard />
          <PhotosCard />
        </>
      )}
      {section === 'training' && (
        <>
          <LiftProgressCard />
          <MuscleCard />
          <RecoveryCard />
        </>
      )}
      {section === 'nutrition' && <ProteinCalendar />}
    </>
  );
}
