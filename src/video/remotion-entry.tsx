import { Composition, registerRoot } from "remotion";
import { calculateVideoMetadata, motionTemplates } from "./registry";

function Root() {
  return <>{Object.values(motionTemplates).map((template) => (
    <Composition key={template.id} id={template.id} component={template.component}
      defaultProps={{ plan: template.build(template.defaults), urls: {} }}
      calculateMetadata={calculateVideoMetadata} />
  ))}</>;
}

registerRoot(Root);
