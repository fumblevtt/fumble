import { NoteView } from '@client/features/notes/components/NoteTabs';
import { createFileRoute } from '@tanstack/react-router';
import { requirePlayerProfile } from './-profile';
import { StandalonePage } from './-standalone';

export const Route = createFileRoute('/room/$id/popout/note/$noteId')({
  beforeLoad: async ({ params }) => {
    await requirePlayerProfile(params.id);
  },
  component: RouteComponent,
});

function RouteComponent() {
  const { id, noteId } = Route.useParams();
  return (
    <StandalonePage roomId={id}>
      <NoteView
        noteId={noteId}
        active
      />
    </StandalonePage>
  );
}
