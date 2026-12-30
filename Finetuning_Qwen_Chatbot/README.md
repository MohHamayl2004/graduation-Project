# Finetuning_Qwen_Chatbot

**Author** — Tareq ([Tareqbtw](https://github.com/Tareqbtw))

BF16 LoRA adapter for the NIPRAS Arabic math tutor. Load it with the [Qwen3.5-9B base checkpoint](https://huggingface.co/Qwen/Qwen3.5-9B).

## Training

This v4 run used an NVIDIA L4, one epoch over 10,000 synthetic Arabic tutor examples, and 2,500 optimizer steps. The LoRA rank is 16. The dataset emphasizes clear correction of incorrect student answers, alternative explanations, and tutoring within the lesson context.

## Evaluation

The base and tuned models were compared on 120 prompts sampled from a separate 1,200-example holdout. The basic JSON shape check passed on 2 of 120 base responses and 120 of 120 tuned responses. These scores measure response formatting. Mathematical accuracy and teaching quality need independent review before student deployment.

## Loading

Install Git LFS, check out the model branch, and run `git lfs pull`. Load this directory as a PEFT adapter with the Qwen3.5-9B base and the supplied tokenizer files. Disable Qwen thinking mode to match the evaluation setup.
