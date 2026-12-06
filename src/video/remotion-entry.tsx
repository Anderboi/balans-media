import { Composition, registerRoot } from "remotion";
import { calculateVideoMetadata, motionTemplates, universalComposition } from "./registry";
import { compileSceneTimeline } from "../lib/video/scene-plan";

function Root() {
  return <>{Object.values(motionTemplates).map((template) => (
    <Composition key={template.id} id={template.id} component={template.component}
      defaultProps={{ plan: template.build(template.defaults), urls: {} }}
      calculateMetadata={calculateVideoMetadata} />
  ))}
    <Composition id={universalComposition.id} component={universalComposition.component}
      defaultProps={{ plan: compileSceneTimeline([], []), urls: {} }} calculateMetadata={calculateVideoMetadata} />
  </>;
}

registerRoot(Root);
