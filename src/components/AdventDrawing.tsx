import { Suspense, lazy } from 'react';
import { loadDrawings } from '../advent/drawings/load';
import { useMoving } from '../drawn';

const Drawing = lazy(loadDrawings);

function EmptySheet() {
  useMoving(true);
  return null;
}

// A child's drawing of the story behind a door. The sheet keeps its place until the drawing is there.
export default function AdventDrawing({ day, label }: { day: number; label: string }) {
  return (
    <div className="advent-drawing" role="img" aria-label={label}>
      <Suspense fallback={<EmptySheet />}>
        <Drawing day={day} />
      </Suspense>
    </div>
  );
}
