export type Category = "Space" | "Robots" | "Simulation";

export interface Project {
  slug: string;
  title: string;
  repo: string;
  category: Category;
  /** A few plain words. */
  line: string;
  /** One sentence, plain words. */
  blurb: string;
  /** The single most impressive fact, and what it measures. */
  stat: [value: string, label: string];
  tags: string[];
  /** Files in public/media. `video` or `alt` is what hovering reveals. */
  image: string;
  video?: string;
  alt?: string;
}

export const categories: { name: Category; line: string }[] = [
  { name: "Space", line: "Software that looks up" },
  { name: "Robots", line: "Machines I designed, wired and programmed" },
  { name: "Simulation", line: "Arms and swarms, tested in physics engines first" },
];

export const projects: Project[] = [
  {
    slug: "ar-satellite-tracker",
    title: "AR Satellite Tracker",
    repo: "jakedonnini/AR_satellite_tracker",
    category: "Space",
    line: "Names the satellite you point your phone at",
    blurb: "Point your phone at the night sky and it names the satellite you're looking at.",
    stat: ["16,000", "satellites tracked live"],
    tags: ["Android", "Kotlin", "AR"],
    image: "ar-satellite-tracker.webp",
    alt: "ar-satellite-tracker-2.webp",
  },
  {
    slug: "hue-ros-packages",
    title: "Logo Painting Robot",
    repo: "jakedonnini/Hue_Ros_Packages",
    category: "Robots",
    line: "A rover that paints giant logos to within 1 cm",
    blurb: "An autonomous rover that paints huge logos on the ground, steered by RTK GPS and a Kalman filter.",
    stat: ["< 1 cm", "positioning accuracy"],
    tags: ["ROS2", "C++", "Python", "Sensor fusion"],
    image: "hue-ros-packages.webp",
    video: "hue-ros-packages.mp4",
  },
  {
    slug: "ar-robotics-simulator",
    title: "AR Robotics Simulator",
    repo: "jakedonnini/OpenXR_Unity_MuJoCo_ROS2_Robotics_Simulator",
    category: "Simulation",
    line: "Hand blocks to a robot arm standing in your room",
    blurb: "Put on a headset and hand blocks to a simulated robot arm standing in your own room.",
    stat: ["4 systems", "Unity, MuJoCo, ROS2 and OpenXR as one"],
    tags: ["Unity", "MuJoCo", "ROS2", "OpenXR"],
    image: "ar-robotics-simulator.webp",
    video: "ar-robotics-simulator.mp4",
  },
  {
    slug: "Machine-Learning-Brain-Robotic-Interface",
    title: "Brain-Controlled Car",
    repo: "jakedonnini/Machine-Learning-Brain-Robotic-Interface",
    category: "Robots",
    line: "A robot car you drive with brain signals",
    blurb: "A neural network reads EEG signals and turns them into driving commands for a robot car.",
    stat: ["200+", "EEG samples trained on"],
    tags: ["TensorFlow", "ESP32", "STM32", "RTOS"],
    image: "eeg-car.webp",
    video: "eeg-car.mp4",
  },
  {
    slug: "franka-arm-mpc",
    title: "Franka Arm Control",
    repo: "jakedonnini/franka-arm-mpc",
    category: "Simulation",
    line: "Moves a seven-joint arm to any target point",
    blurb: "Inverse kinematics in C++ that moves a seven-joint arm to a target point.",
    stat: ["7 joints", "simulated in real time"],
    tags: ["C++", "MuJoCo", "Eigen"],
    image: "franka-arm.webp",
    video: "franka-arm.mp4",
  },
  {
    slug: "meam-510-robot-project",
    title: "Trophy-Hunting Robot",
    repo: "jakedonnini/MEAM_510_Robot",
    category: "Robots",
    line: "Finds and grabs trophies on its own",
    blurb: "Tracks beacons, follows walls and grabs trophies on its own in a robot game.",
    stat: ["63 / 50", "final project score"],
    tags: ["ESP32", "C++", "PCB", "PID"],
    image: "meam-510.webp",
    alt: "meam-510-2.webp",
  },
  {
    slug: "kilobot-swarm",
    title: "Kilobot Swarm",
    repo: "jakedonnini/Kilobot_swarm",
    category: "Simulation",
    line: "Simple robots that build a shape with no leader",
    blurb: "Dozens of simple robots that build a shape together, with no leader and only local rules.",
    stat: ["0 leaders", "every robot follows the same rules"],
    tags: ["Python", "Swarm control"],
    image: "kilobot-swarm.webp",
    video: "kilobot-swarm.mp4",
  },
  {
    slug: "forward-kinematics-visualization-tool",
    title: "Kinematics Visualizer",
    repo: "jakedonnini/Forward-Kinematics-Visualization-Tool",
    category: "Simulation",
    line: "Shows every joint frame of a robot arm",
    blurb: "Draws every joint frame of a robot arm, so a wrong transform is obvious at a glance.",
    stat: ["Every frame", "drawn from your matrices"],
    tags: ["Python", "ROS2", "Gazebo"],
    image: "forward-kinematics.webp",
    alt: "forward-kinematics-2.webp",
  },
];

const base = import.meta.env.BASE_URL.replace(/\/$/, "");
export const asset = (path: string) => `${base}/${path}`;
export const media = (file: string) => asset(`media/${file}`);
export const repoUrl = (p: Project) => `https://github.com/${p.repo}`;
