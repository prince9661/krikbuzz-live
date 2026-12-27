import type { TeamInfo } from "@krikbuzz/shared";

export const DEMO_TEAMS: [TeamInfo, TeamInfo] = [
  {
    name: "Mumbai Mavericks",
    shortName: "MUM",
    players: [
      "Aarav Sharma",
      "Rohan Verma",
      "Kabir Malhotra",
      "Devansh Patel",
      "Vivaan Nair",
      "Arjun Kulkarni",
      "Siddharth Rao",
      "Karan Deshmukh",
      "Nikhil Joshi",
      "Pranav Iyer",
      "Yash Chawla",
    ],
  },
  {
    name: "Bengaluru Blasters",
    shortName: "BLR",
    players: [
      "Ishaan Reddy",
      "Aditya Menon",
      "Vikram Gowda",
      "Raghav Hegde",
      "Tanmay Bhat",
      "Surya Krishnan",
      "Harsha Shetty",
      "Manish Kamath",
      "Varun Naik",
      "Deepak Murthy",
      "Chetan Rao",
    ],
  },
];

// Indices 5..10 (6 players) are primary/part-time bowlers so 20 overs (max 4 each) is always satisfiable
export const BOWLER_START_INDEX = 5;
