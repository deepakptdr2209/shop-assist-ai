from app.agents.product_agent import build_product_agent


def main():
    agent = build_product_agent()

    question = "Find Nova Commuter Pack Olive 0024."

    result = agent.invoke(
        {
            "messages": [
                {
                    "role": "user",
                    "content": question,
                }
            ]
        }
    )

    print("\n========== AGENT EXECUTION ==========\n")

    for message in result["messages"]:

        if message.type == "ai" and message.tool_calls:
            for tool_call in message.tool_calls:
                print("Tool selected:", tool_call["name"])
                print("Arguments:", tool_call["args"])

        elif message.type == "tool":
            print("\nTool executed:", message.name)
            print("Tool result:", message.content)

    final_message = result["messages"][-1]

    print("\n========== FINAL AI RESPONSE ==========\n")
    print(final_message.content)


if __name__ == "__main__":
    main()