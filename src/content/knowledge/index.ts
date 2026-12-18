import { exerciseStressTest } from "./exercise-stress-test";
import { readingYourResult } from "./reading-your-result";
import { thalliumStressTest } from "./thallium-stress-test";
import type { Topic } from "./types";

export const TOPICS: readonly Topic[] = [exerciseStressTest, thalliumStressTest, readingYourResult];

export const topicBySlug = (slug: string) => TOPICS.find((topic) => topic.slug === slug);
