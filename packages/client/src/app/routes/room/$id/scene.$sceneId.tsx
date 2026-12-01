import { createFileRoute } from '@tanstack/react-router';
import { requireSceneAdmin, validateSceneSearch } from './-profile';
import { ScenePage } from './-scene';

export const Route = createFileRoute('/room/$id/scene/$sceneId')({
  validateSearch: validateSceneSearch,
  beforeLoad: ({ params, search }) => requireSceneAdmin(params, search),
  component: RouteComponent,
});

function RouteComponent() {
  const { id, sceneId } = Route.useParams();
  return (
    <ScenePage
      roomId={id}
      sceneId={sceneId}
      popout={false}
    />
  );
}
