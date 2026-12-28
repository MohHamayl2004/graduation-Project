import { Navigate, useParams } from "react-router-dom";
import { rateOfChangePart1 } from "../../data/boards/rateOfChangePart1.js";
import part1Timings from "../../data/boards/rateOfChangePart1.timings.json";
import Whiteboard from "./Whiteboard";

const boards = { "1-1-p1": { lesson: rateOfChangePart1, timings: part1Timings } };

export default function BoardLesson() {
  const { code } = useParams();
  const board = boards[code];
  return board ? <Whiteboard key={code} {...board} /> : <Navigate to="/lectures" replace />;
}
