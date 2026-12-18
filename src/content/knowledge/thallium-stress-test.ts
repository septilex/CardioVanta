import type { Topic } from "./types";

export const thalliumStressTest: Topic = {
  slug: "thallium-stress-test",
  title: "Thallium stress test",
  category: "Diagnostic markers",
  summary: {
    text: "A scan that shows how well blood reaches the heart muscle, both while the heart works hard and at rest. Comparing the two pictures helps show whether an area gets too little blood only under strain, or looks the same in both.",
    sources: ["mp-nuclear-stress", "mps-evidence-2004"],
  },
  assessmentFields: ["thal"],
  inAssessment: {
    title: "“Thallium Stress Test”",
    body: {
      text: "You pick one result: Normal, Fixed Defect or Reversible Defect. It comes from a scan at a hospital or imaging centre, so you need a scan report to answer it.",
      sources: ["cv-contract", "cv-field-help", "nhlbi-heart-tests"],
    },
  },
  explorerStructures: ["left-ventricle", "left-anterior-descending-artery"],
  explorerHeading: "The left ventricle and its arteries",
  widget: {
    kind: "perfusion-map",
    heading: "Try it: stress, then rest",
    intro: {
      text: "The circle is the left ventricle, the chamber that pumps blood to the body, flattened out. The centre is the tip and the edge is the base.",
      sources: ["nhlbi-blood-flow", "eacvi-spect-2025", "brazil-nuclear-2020"],
    },
    captions: {
      normal: {
        stress: { title: "Even colour", text: "All of the muscle takes up the tracer while the heart works hard.", sources: ["mps-evidence-2004"] },
        rest: { title: "Still even", text: "The resting picture matches the stress picture, so there is no defect to see.", sources: ["mps-evidence-2004"] },
      },
      reversible: {
        stress: {
          title: "A dark area appears",
          text: "Part of the front wall and septum (the wall between the two sides) gets too little blood while the heart works hard.",
          sources: ["mps-evidence-2004", "eacvi-spect-2025"],
        },
        rest: {
          title: "The dark area fills in",
          text: "At rest the same area looks normal again. That change is what makes the defect “reversible”.",
          sources: ["mps-evidence-2004", "eacvi-spect-2025"],
        },
      },
      fixed: {
        stress: {
          title: "A dark area appears",
          text: "Part of the front wall and septum takes up little tracer. This picture alone can’t show whether the defect is fixed or reversible.",
          sources: ["eacvi-spect-2025"],
        },
        rest: {
          title: "The dark area stays",
          text: "It is still dark at rest. A defect that is the same in both pictures is called “fixed”.",
          sources: ["mps-evidence-2004", "eacvi-spect-2025"],
        },
      },
    },
  },
  sections: [
    {
      id: "how-it-works",
      heading: "How the scan works",
      layout: "steps",
      items: [
        {
          title: "The heart is stressed",
          paragraphs: [
            {
              text: "This is done by exercise on a treadmill or bike, or by a medicine with a similar effect. A small amount of a radioactive tracer, such as thallium, is injected.",
              sources: ["mp-nuclear-stress", "mp-stress-tests"],
            },
          ],
        },
        {
          title: "Muscle takes up the tracer",
          paragraphs: [
            { text: "Muscle with good blood flow takes up more of it. Areas with poor blood flow take up less, and are drawn darker here.", sources: ["viability-2011"] },
          ],
        },
        {
          title: "Two pictures are compared",
          paragraphs: [
            {
              text: "A special camera takes one set of pictures for stress and one for rest. What changes between the two is the result.",
              sources: ["mp-nuclear-stress", "nhlbi-heart-tests", "eacvi-spect-2025"],
            },
          ],
        },
      ],
      note: {
        text: "Thallium is an older tracer. A 2025 European expert statement advises against using it routinely today. Newer tracers are read in the same way, by comparing stress and rest.",
        sources: ["eacvi-spect-2025"],
      },
    },
    {
      id: "results",
      heading: "The three results",
      layout: "definitions",
      items: [
        {
          title: "Normal",
          paragraphs: [
            { text: "Even uptake in both pictures. Blood flow through the heart’s arteries is probably normal.", sources: ["mp-nuclear-stress", "mps-evidence-2004"] },
          ],
        },
        {
          title: "Reversible defect",
          paragraphs: [
            {
              text: "An area is dark under stress but fills in at rest. That area gets too little blood when the heart works hard, which usually points to a narrowed artery.",
              sources: ["mps-evidence-2004", "eacvi-spect-2025"],
            },
          ],
        },
        {
          title: "Fixed defect",
          paragraphs: [
            {
              text: "An area is dark in both pictures. It often points to scarred muscle, for example after an earlier heart attack. It can also be a false shadow, for example where the diaphragm blocks part of the signal.",
              sources: ["mps-evidence-2004", "eacvi-spect-2025"],
            },
          ],
        },
      ],
    },
  ],
  model: {
    title: "The input the model relies on most",
    paragraphs: [
      {
        text: "Shuffling this input hurts the model’s ranking score more than shuffling any other. A reversible defect pushes the estimate up, a normal result pushes it down, and a fixed defect barely moves it.",
        sources: ["cv-model-metadata", "cv-model-weights", "cv-model-background"],
      },
    ],
    caution: {
      text: "This is what happens in this model, trained on 242 patients from one dataset. It is not proof of what causes heart disease.",
      sources: ["cv-model-metadata", "cv-explain"],
    },
  },
  quiz: {
    question: "An area is dark after exercise but looks normal at rest. What is that result called?",
    options: ["Normal", "Fixed defect", "Reversible defect"],
    answer: 2,
    right: { text: "Yes. The defect is there under stress and gone at rest, so it is reversible.", sources: ["eacvi-spect-2025"] },
    wrong: {
      text: "Not quite. A normal scan is even in both pictures, and a fixed defect stays dark in both. Dark only under stress is a reversible defect.",
      sources: ["eacvi-spect-2025", "mps-evidence-2004"],
    },
  },
  related: [
    { label: "The exercise stress test", href: "/knowledge/exercise-stress-test" },
    { label: "Number of major vessels", href: "/knowledge#input-ca" },
    { label: "Reading your result", href: "/knowledge/reading-your-result" },
  ],
  sources: [
    "mp-nuclear-stress",
    "mp-stress-tests",
    "nhlbi-heart-tests",
    "nhlbi-blood-flow",
    "eacvi-spect-2025",
    "mps-evidence-2004",
    "brazil-nuclear-2020",
    "viability-2011",
    "cv-contract",
    "cv-field-help",
    "cv-model-metadata",
    "cv-model-weights",
    "cv-model-background",
    "cv-explain",
  ],
  lastChecked: "2026-12-18",
};
