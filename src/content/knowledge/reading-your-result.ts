import type { Topic } from "./types";

export const readingYourResult: Topic = {
  slug: "reading-your-result",
  title: "Reading your result",
  category: "The result screen",
  summary: {
    text: "The Assessment ends with one percentage and the inputs that moved it. This page explains what both mean, and what they can’t tell you.",
    sources: ["cv-result-screen"],
  },
  assessmentFields: [],
  inAssessment: {
    title: "The result screen",
    body: {
      text: "The result needs all 13 inputs. The Result tab shows the percentage, and the Why tab shows a bar for each input.",
      sources: ["cv-result-screen", "cv-contract"],
    },
  },
  explorerStructures: ["left-anterior-descending-artery"],
  explorerHeading: "One of the arteries the estimate is about",
  widget: {
    kind: "sample-results",
    heading: "Try it: change one value",
    intro: {
      text: "Three made-up patients, based on the Assessment’s own sample. Each differs from the one before by a single input, so you can see what that change does.",
      sources: ["cv-field-help"],
    },
    sample: {
      title: "The Assessment’s own sample",
      text: "A made-up 58-year-old man with the values the Assessment opens with. Patients B and C each change one more of them.",
      sources: ["cv-field-help"],
    },
    note: {
      text: "The bars are on the model’s internal score, compared with the average patient it learned from. They show what the model relied on, not what causes heart disease.",
      sources: ["cv-explain", "cv-result-screen"],
    },
  },
  sections: [
    {
      id: "the-percentage",
      heading: "What the percentage means",
      layout: "prose",
      items: [
        {
          paragraphs: [
            {
              text: "The result is labelled “Modelled probability of significant obstructive CAD”. CAD is coronary artery disease, a narrowing of the blood vessels that supply the heart.",
              sources: ["cv-result-screen", "mp-chd"],
            },
            {
              text: "“Significant obstructive” has an exact meaning here: at least one major coronary artery is narrowed by more than 50%. In the data the model learned from, this was checked by coronary angiography, an X-ray test that uses dye to show blockages.",
              sources: ["cv-contract", "nhlbi-heart-tests"],
            },
            {
              text: "The number is about whether that narrowing is present now. It doesn’t predict a future heart attack or other event.",
              sources: ["cv-result-screen"],
            },
          ],
        },
      ],
    },
    {
      id: "no-risk-label",
      heading: "Why there is no low, medium or high",
      layout: "prose",
      items: [
        {
          paragraphs: [
            {
              text: "A label like “high” needs a threshold, a cut-off where one label ends and the next begins. No clinically validated threshold exists for this model, so the Assessment shows only the percentage.",
              sources: ["cv-model-metadata", "cv-result-screen"],
            },
          ],
        },
      ],
    },
    {
      id: "what-moved-it",
      heading: "What “What moved this estimate” shows",
      layout: "prose",
      items: [
        {
          paragraphs: [
            {
              text: "It lists the inputs that moved the model’s score most for one set of answers, compared with the average patient in its data. It shows how the calculation responded to those values. It is not a list of causes.",
              sources: ["cv-explain", "cv-result-screen"],
            },
          ],
        },
      ],
    },
    {
      id: "why-bars-dont-add-up",
      heading: "Why the bars don’t add up to the percentage",
      layout: "prose",
      items: [
        {
          paragraphs: [
            {
              text: "The model first adds everything into a raw score, on a scale called log-odds that has no top or bottom. The bars are pieces of that raw score.",
              sources: ["cv-explain", "cv-model-weights"],
            },
            {
              text: "A last step, calibration, bends the score into a percentage between 0 and 100. Near the middle a small change in score moves the percentage a lot. Near 0 or 100 the same change hardly moves it.",
              sources: ["cv-model-weights", "cv-explain"],
            },
          ],
        },
      ],
    },
    {
      id: "limits",
      heading: "What it can and can’t tell you",
      layout: "definitions",
      items: [
        {
          title: "It can",
          paragraphs: [
            {
              text: "Show how a research model responds to a set of measurements. Use it to start a conversation with a doctor, not as an answer.",
              sources: ["cv-result-screen"],
            },
          ],
        },
        {
          title: "It can’t",
          paragraphs: [
            {
              text: "Confirm or rule out heart disease on its own. It is not a diagnosis, and the model is not clinically validated.",
              sources: ["cv-result-screen"],
            },
          ],
        },
        {
          title: "Who it learned from",
          paragraphs: [
            {
              text: "242 patients from a 1980s study at one US hospital, all referred for coronary angiography. About 46 in 100 of them had the disease, far more than in the general population.",
              sources: ["cv-result-screen", "cv-model-metadata"],
            },
          ],
        },
        {
          title: "If you feel unwell now",
          paragraphs: [
            {
              text: "For chest pain, breathlessness or fainting, call your local emergency number.",
              sources: ["cv-result-screen", "nhlbi-angina"],
            },
          ],
        },
      ],
    },
  ],
  model: {
    title: "Tested only on its own data",
    paragraphs: [
      {
        text: "In repeated tests on those 242 patients, the model’s ranking score (ROC-AUC) was 0.91. On that scale 1 is perfect and 0.5 is chance. It has not been validated on patients from anywhere else.",
        sources: ["cv-evaluation", "cv-result-screen"],
      },
    ],
    caution: {
      text: "These figures describe this model, trained on 242 patients from one dataset. They are not proof that it works for other people.",
      sources: ["cv-evaluation", "cv-model-metadata"],
    },
  },
  quiz: {
    question: "A result lists “Chest Pain Type” under “Toward a higher estimate”. What does that tell you?",
    options: ["Chest pain is causing heart disease", "That answer raised the model’s score", "The percentage is a diagnosis"],
    answer: 1,
    right: {
      text: "Yes. It describes how the model’s calculation responded to that answer, and nothing more.",
      sources: ["cv-explain", "cv-result-screen"],
    },
    wrong: {
      text: "Not quite. The list shows how the model’s calculation responded to the answers. It doesn’t show causes, and the result is not a diagnosis.",
      sources: ["cv-explain", "cv-result-screen"],
    },
  },
  related: [
    { label: "Thallium stress test", href: "/knowledge/thallium-stress-test" },
    { label: "The exercise stress test", href: "/knowledge/exercise-stress-test" },
    { label: "How the Estimate Works", href: "/about" },
  ],
  sources: [
    "mp-chd",
    "nhlbi-heart-tests",
    "nhlbi-angina",
    "cv-contract",
    "cv-field-help",
    "cv-result-screen",
    "cv-explain",
    "cv-model-weights",
    "cv-model-metadata",
    "cv-evaluation",
  ],
  lastChecked: "2026-12-18",
};
