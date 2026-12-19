import React from 'react';
import SystemStatesScreen from '../components/screens/SystemStatesScreen';

export default function ExplorerNotFound() {
  return (
    <div className="exp-shell">
      <main className="exp-main">
        <SystemStatesScreen mode="not-found" />
      </main>
    </div>
  );
}
