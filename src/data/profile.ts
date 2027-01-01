/** Everything the page says about Jake. Edit here; every section reads from this file. */
export const profile = {
  name: "Jake Donnini",
  title: "Robotics engineer",
  email: "jakedonnini@gmail.com",
  github: "https://github.com/jakedonnini",
  linkedin: "https://www.linkedin.com/in/jake-donnini/",
};

export interface Role {
  company: string;
  role: string;
  when: string;
  /** One line on what the job is about. */
  short: string;
}

/** Newest first. The landing view names the first as the current job. */
export const roles: Role[] = [
  { company: "Humatics", role: "Robotics Engineer", when: "April 2026 to now", short: "Mobile robots that work while moving" },
  { company: "MIT Lincoln Laboratory", role: "Electrical Engineer", when: "September 2025 to April 2026", short: "Integration and testing of space hardware" },
  { company: "SpaceX", role: "Power Electronics Engineering Intern", when: "May to August 2024", short: "Power electronics for Starlink on Starship" },
];

export const education = [
  { degree: "Master of Engineering in Robotics", school: "University of Pennsylvania", honor: "Summa cum laude" },
  { degree: "Bachelor of Electrical Engineering", school: "University of Pennsylvania", honor: "Summa cum laude" },
];
