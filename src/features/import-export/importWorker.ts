import { ValidationError } from '../../core/errors';
import {
  parseSpreadsheetBuffer,
  type SpreadsheetWorkerRequest,
  type SpreadsheetWorkerResponse,
} from './spreadsheetParser';

self.onmessage = async (event: MessageEvent<SpreadsheetWorkerRequest>) => {
  const payload = event.data;

  try {
    const parsed = await parseSpreadsheetBuffer(
      payload.buffer,
      payload.fileName,
      (pct, rowsParsed) => {
        const progressMsg: SpreadsheetWorkerResponse = {
          type: 'progress',
          pct,
          rowsParsed,
        };
        self.postMessage(progressMsg);
      }
    );

    const resultMsg: SpreadsheetWorkerResponse = {
      type: 'result',
      parsed,
    };
    self.postMessage(resultMsg);
  } catch (err) {
    const code =
      err instanceof ValidationError && typeof err.details?.issueCode === 'string'
        ? err.details.issueCode
        : 'PARSE_FAILED';
    const message = err instanceof Error ? err.message : 'Failed to parse spreadsheet';
    const errorMsg: SpreadsheetWorkerResponse = {
      type: 'error',
      code,
      message,
    };
    self.postMessage(errorMsg);
  }
};
