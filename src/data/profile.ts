/** Everything the page says about Jake. Edit here; every section reads from this file. */
export const profile = {
  name: "Jake Donnini",
  title: "Robotics and space hardware engineer",
  email: "jakedonnini@gmail.com",
  github: "https://github.com/jakedonnini",
  linkedin: "https://www.linkedin.com/in/jake-donnini/",
};

export interface Role {
  company: string;
  role: string;
  /** Leave empty to hide. */
  when: string;
  /** One line for the landing view. */
  short: string;
  points: string[];
}

export const roles: Role[] = [
  {
    company: "Humatics",
    role: "Robotics Engineer",
    when: "Since April 2026",
    short: "Robots that hand off parts while moving",
    points: [
      "Built the IMTS 2026 demo, in which a mobile manipulator hands a box to a second robot while both are moving.",
      "Built an in-motion bolt-torquing robot cell in under a month.",
    ],
  },
  {
    company: "MIT Lincoln Laboratory",
    role: "Electrical Engineer",
    when: "September 2025 to April 2026",
    short: "Integration tests for space hardware",
    points: ["Designed and ran system integration tests for level 1 space hardware."],
  },
  {
    company: "SpaceX",
    role: "Power Electronics Engineering Intern",
    when: "Summer 2024",
    short: "Power for Starlink boards on Starship",
    points: [
      "Owned power rail stability for next-generation Starlink boards on Starship, improving most rails by over 70%.",
      "Cut 20+ components and shrank the cascaded buck converters by 30%.",
      "Wrote a Python stability tool the team kept using, saving over 5 hours per regulator.",
    ],
  },
  {
    company: "Piasecki Aircraft",
    role: "Electrical Engineering and Automation Intern",
    when: "Summer 2023",
    short: "High voltage for a hydrogen helicopter",
    points: [
      "Took the high-voltage pre-charge circuits for a hydrogen helicopter prototype from design to hardware-in-the-loop testing.",
      "Built high-voltage harnesses rated beyond 500 V.",
    ],
  },
];

export const education = [
  { degree: "Master's in Robotics", school: "University of Pennsylvania", honor: "Summa cum laude" },
  { degree: "Bachelor's in Electrical Engineering", school: "University of Pennsylvania", honor: "Summa cum laude" },
];

export const skills = [
  { group: "Robotics", items: ["ROS2", "MuJoCo", "Sensor fusion", "Kalman filters", "Inverse kinematics", "TensorFlow"] },
  { group: "Electronics", items: ["Altium", "PCB design", "Power electronics", "High voltage", "LTspice", "HITL testing"] },
  { group: "Software", items: ["C++", "Python", "Embedded C", "C#", "RTOS", "Unity", "Linux"] },
  { group: "Making", items: ["SolidWorks", "CNC and manual machining", "3D printing", "Laser cutting", "Soldering"] },
];
