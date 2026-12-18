import type { Topic } from "./types";

export const exerciseStressTest: Topic = {
  slug: "exercise-stress-test",
  title: "The exercise stress test",
  category: "Exercise response",
  summary: {
    text: "A test that records the heart’s electrical activity while you walk or pedal at a rising pace. Four of the Assessment’s 13 inputs come from it.",
    sources: ["mp-exercise-stress", "cv-field-help"],
  },
  assessmentFields: ["thalach", "exang", "oldpeak", "slope"],
  inAssessment: {
    title: "Four fields, one test",
    body: {
      text: "Maximum Heart Rate Achieved, Exercise Induced Angina, ST Depression Induced by Exercise, and Slope of Peak Exercise ST Segment. You need a stress test report to answer them.",
      sources: ["cv-contract", "cv-field-help"],
    },
  },
  explorerStructures: ["left-anterior-descending-artery", "left-ventricle"],
  explorerHeading: "An artery that feeds the heart muscle",
  widget: {
    kind: "ecg-trace",
    heading: "Try it: move the ST segment",
    intro: {
      text: "This is one heartbeat on an electrocardiogram (ECG), a recording of the heart’s electrical activity. The ST segment starts at the J point, where the tall spike (QRS) ends.",
      sources: ["nhlbi-heart-tests", "j-point-2021"],
    },
    rangeNote: {
      text: "The slider stops at 4 mm to keep the drawing readable. The patients the model learned from ranged from 0 to 6.2 mm.",
      sources: ["cv-contract"],
    },
    captions: {
      none: {
        title: "No ST depression",
        text: "Where it is measured, the ST segment sits level with the baseline. In the Assessment this is 0.",
        sources: ["cv-field-help"],
      },
      small: {
        title: "A drop of {mm} mm",
        text: "The ST segment sits slightly below the baseline. The usual sign doctors look for is a drop of 1 mm or more.",
        sources: ["est-guide-2026"],
      },
      flat: {
        title: "A flat drop of {mm} mm",
        text: "A flat drop of 1 mm or more, seen in at least three beats in a row, is the usual definition of an abnormal ST segment.",
        sources: ["est-guide-2026", "est-review-2017"],
      },
      down: {
        title: "A downsloping drop of {mm} mm",
        text: "The segment keeps falling after the J point. Like a flat drop, 1 mm or more in at least three beats in a row is the usual definition of abnormal.",
        sources: ["est-guide-2026"],
      },
      up: {
        title: "An upsloping drop of {mm} mm",
        text: "The segment climbs back towards the baseline. When it climbs quickly, a drop this small is usually a normal response to exercise.",
        sources: ["est-guide-2026"],
      },
      upDeep: {
        title: "An upsloping drop of {mm} mm",
        text: "How fast it climbs matters here. With a slow climb, a drop of more than 1.5 mm is treated as abnormal.",
        sources: ["est-guide-2026", "est-review-2017"],
      },
    },
  },
  sections: [
    {
      id: "the-test",
      heading: "What happens in the test",
      layout: "steps",
      items: [
        {
          title: "You are connected",
          paragraphs: [
            {
              text: "Sticky patches on your chest connect to an ECG monitor, which follows the heart’s electrical activity. A cuff on your arm measures blood pressure.",
              sources: ["mp-exercise-stress"],
            },
          ],
        },
        {
          title: "The effort rises",
          paragraphs: [
            { text: "You walk on a treadmill or pedal a bike. About every 3 minutes it gets faster, steeper or harder.", sources: ["mp-exercise-stress"] },
          ],
        },
        {
          title: "The test stops",
          paragraphs: [
            {
              text: "It ends when you reach a target heart rate. It ends sooner if you get chest pain or other symptoms, or if the ECG shows a problem.",
              sources: ["mp-stress-tests"],
            },
          ],
        },
      ],
    },
    {
      id: "maximum-heart-rate",
      heading: "Maximum heart rate",
      layout: "prose",
      items: [
        {
          paragraphs: [
            {
              text: "The heart beats faster as exercise gets harder. This field records the highest rate reached during the test, in beats per minute.",
              sources: ["est-guide-2026", "cv-field-help"],
            },
            {
              text: "The expected maximum depends on age. Beta blockers, a type of heart medicine, can keep the rate lower during the test.",
              sources: ["est-guide-2026"],
            },
          ],
        },
      ],
    },
    {
      id: "exercise-induced-angina",
      heading: "Exercise-induced angina",
      layout: "prose",
      items: [
        {
          paragraphs: [
            {
              text: "Angina is chest pain or discomfort felt when part of the heart muscle doesn’t get enough oxygen-rich blood. It can feel like pressure, squeezing, tightness or burning.",
              sources: ["nhlbi-angina"],
            },
            {
              text: "A hard-working heart needs more oxygen, and narrowed arteries may not deliver it. The field records Yes or No: did the exercise bring on this pain?",
              sources: ["mp-stable-angina", "cv-field-help"],
            },
          ],
        },
      ],
    },
    {
      id: "st-segment",
      heading: "ST depression and slope",
      layout: "definitions",
      items: [
        {
          title: "ST depression",
          paragraphs: [
            {
              text: "How far the ST segment drops below the baseline, in millimetres on the ECG grid. The field compares exercise with rest, and 0 means no drop.",
              sources: ["est-guide-2026", "cv-field-help"],
            },
          ],
        },
        {
          title: "ST slope",
          paragraphs: [
            {
              text: "The direction the segment takes at peak exercise: upsloping, flat or downsloping. Flat and downsloping drops are fairly specific signs of poor blood supply to the heart muscle.",
              sources: ["cv-field-help", "est-review-2017"],
            },
          ],
        },
        {
          title: "What it can’t settle",
          paragraphs: [
            {
              text: "The trace alone misses many cases. It can also give false alarms, for example in people taking digitalis, a heart medicine. Heart imaging is sometimes added to the test.",
              sources: ["est-review-2017", "est-guide-2026", "mp-exercise-stress"],
            },
          ],
        },
      ],
    },
  ],
  model: {
    title: "A higher maximum heart rate lowers the estimate",
    paragraphs: [
      {
        text: "Exercise angina and a deeper ST depression push the estimate up. A flat slope also pushes it up, an upsloping one pushes it down, and a downsloping one barely moves it.",
        sources: ["cv-model-weights", "cv-model-background"],
      },
      {
        text: "Of the four, ST depression matters most to the model. It ranks fourth of all 13 inputs.",
        sources: ["cv-model-metadata"],
      },
    ],
    caution: {
      text: "This is what happens in this model, trained on 242 patients from one dataset. It is not proof of what causes heart disease.",
      sources: ["cv-model-metadata", "cv-explain"],
    },
  },
  quiz: {
    question: "What does “Maximum Heart Rate Achieved” record?",
    options: ["Your resting heart rate", "The highest rate reached during the test", "The highest rate that is safe for you"],
    answer: 1,
    right: { text: "Yes. It is the highest rate reached during the exercise test, in beats per minute.", sources: ["cv-field-help"] },
    wrong: {
      text: "Not quite. It is the highest rate actually reached during the exercise test, not a resting rate or a safety limit.",
      sources: ["cv-field-help"],
    },
  },
  related: [
    { label: "Thallium stress test", href: "/knowledge/thallium-stress-test" },
    { label: "Resting ECG results", href: "/knowledge#input-restecg" },
    { label: "Reading your result", href: "/knowledge/reading-your-result" },
  ],
  sources: [
    "mp-exercise-stress",
    "mp-stress-tests",
    "mp-stable-angina",
    "nhlbi-heart-tests",
    "nhlbi-angina",
    "est-guide-2026",
    "est-review-2017",
    "j-point-2021",
    "cv-contract",
    "cv-field-help",
    "cv-model-metadata",
    "cv-model-weights",
    "cv-model-background",
    "cv-explain",
  ],
  lastChecked: "2026-12-18",
};
