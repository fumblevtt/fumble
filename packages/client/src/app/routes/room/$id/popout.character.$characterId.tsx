import { useCharacterEvents } from '@client/features/characters/api/characters';
import { CharacterView } from '@client/features/characters/components/CharacterTabs';
import { createFileRoute } from '@tanstack/react-router';
import { requirePlayerProfile } from './-profile';
import { StandalonePage } from './-standalone';

export const Route = createFileRoute('/room/$id/popout/character/$characterId')({
  beforeLoad: async ({ params }) => {
    await requirePlayerProfile(params.id);
  },
  component: RouteComponent,
});

function RouteComponent() {
  const { id, characterId } = Route.useParams();
  return (
    <StandalonePage roomId={id}>
      <LiveCharacter
        roomId={id}
        characterId={characterId}
      />
    </StandalonePage>
  );
}

function LiveCharacter({ roomId, characterId }: { roomId: string; characterId: string }) {
  useCharacterEvents(roomId);
  return <CharacterView characterId={characterId} />;
}
