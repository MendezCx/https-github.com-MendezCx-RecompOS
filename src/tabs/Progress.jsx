import React from 'react';
import { CheckIn, WeightTrend, WeeklyReport, ScoreCard, AdaptiveCard, RecoveryCard, VolumeCard, ProteinCalendar, PhotosCard } from '../components/ProgressParts';

export default function Progress() {
  return (
    <>
      <CheckIn />
      <WeightTrend />
      <WeeklyReport />
      <ScoreCard />
      <AdaptiveCard />
      <RecoveryCard />
      <VolumeCard />
      <ProteinCalendar />
      <PhotosCard />
    </>
  );
}
